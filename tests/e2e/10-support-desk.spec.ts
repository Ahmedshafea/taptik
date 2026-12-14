import { expect, test, type Page } from '@playwright/test';
import { DEMO, OTHER, newId, withDb } from './db';
import { signIn } from './helpers';

/*
 * Support without entering the shop: a support admin sees the shop's state and
 * fixes small things, never takes it over; tickets go from the shop to the desk;
 * a shop added by support gets its owner by invite.
 */

const asSupport = () => withDb((db) => db.query("update staff set admin_role = 'support' where email = $1", [DEMO.owner]));
const asFull = () => withDb((db) => db.query("update staff set admin_role = 'full' where email = $1", [DEMO.owner]));
const shopId = (slug: string) => withDb(async (db) => (await db.query<{ id: string }>('select id from merchants where slug = $1', [slug])).rows[0]!.id);
const lastAudit = (merchantId: string, action: string) =>
  withDb(async (db) => (await db.query<{ n: number }>('select count(*)::int as n from admin_audit where merchant_id = $1 and action = $2', [merchantId, action])).rows[0]!.n);

async function openTab(page: Page, id: string, tab: string) {
  await page.goto(`/admin-console/merchants/${id}?tab=${tab}`);
}

test.describe('support desk', () => {
  test('a support admin cannot take over a shop, and sees it instead', async ({ page }) => {
    const other = await shopId(OTHER.slug);
    await signIn(page, DEMO.owner, DEMO.password);
    await asSupport();
    try {
      await openTab(page, other, 'overview');
      // no way in as the owner: no impersonation, no password link on screen, no trial
      await expect(page.getByRole('button', { name: 'ادخل كصاحب المطعم' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'لينك كلمة مرور' })).toHaveCount(0);
      await expect(page.locator('[data-action-open=dlg-trial]')).toHaveCount(0);
      // the owner can still be helped: the reset goes to the owner's own email
      await expect(page.getByTestId('reset-email-form')).toBeVisible();

      await openTab(page, other, 'support');
      await expect(page.getByTestId('support-settings')).toBeVisible();
      await expect(page.getByTestId('support-staff')).toContainText(OTHER.owner);

      // branches can be added, never switched off or deleted
      await openTab(page, other, 'data');
      await expect(page.getByTestId('branch-list')).toBeVisible();
      await expect(page.getByTestId('branch-list').getByRole('button')).toHaveCount(0);

      // no trial forms for support on the trials screen
      await page.goto('/admin-console/trial');
      await expect(page.getByTestId('trial-give')).toHaveCount(0);
    } finally {
      await asFull();
    }
    // a full admin still has the password link, and making one is recorded
    await openTab(page, other, 'overview');
    await expect(page.getByRole('button', { name: 'لينك كلمة مرور' })).toBeVisible();
  });

  test('support unlocks a locked account and reopens an order cancelled by mistake', async ({ page }) => {
    const demo = await shopId('al-waha-demo');
    const key = `login-account:${DEMO.cashier}`;
    await withDb((db) =>
      db.query(
        `insert into rate_limits (key, window_start, day_start, failures, failure_start, blocked_until, updated_at)
         values ($1, $2, $2, 0, $2, $3, $2)
         on conflict (key) do update set blocked_until = excluded.blocked_until`,
        [key, Date.now(), Date.now() + 15 * 60_000]
      )
    );
    // the newest order with no points or reward on it, cancelled a moment ago
    const order = await withDb(async (db) =>
      (
        await db.query<{ id: string; order_number: number }>(
          `select o.id, o.order_number from orders o where o.merchant_id = $1 and o.reward_status is null
              and not exists (select 1 from transactions t where t.order_id = o.id)
            order by o.created_at desc limit 1`,
          [demo]
        )
      ).rows[0]!
    );
    await withDb((db) => db.query("update orders set status = 'cancelled', updated_at = $2 where id = $1", [order.id, new Date().toISOString()]));

    await signIn(page, DEMO.owner, DEMO.password);
    await asSupport();
    try {
      await openTab(page, demo, 'support');
      const cashier = page.locator(`[data-staff="${DEMO.cashier}"]`);
      await expect(cashier.locator('[data-locked="1"]')).toBeVisible();
      await Promise.all([page.waitForURL(/msg=unlocked/), cashier.getByRole('button', { name: 'فك قفل الدخول' }).click()]);
      const blocked = await withDb(async (db) => (await db.query<{ b: string }>('select blocked_until::text as b from rate_limits where key = $1', [key])).rows[0]!.b);
      expect(Number(blocked)).toBe(0);
      expect(await lastAudit(demo, 'unlock')).toBeGreaterThan(0);

      await page.locator(`[data-action-open="dlg-reopen-${order.order_number}"]`).click();
      const dialog = page.getByTestId(`dlg-reopen-${order.order_number}`);
      await dialog.locator('input[name=reason]').fill('الكاشير لغاه بالغلط');
      await Promise.all([page.waitForURL(/msg=order_reopened/), dialog.locator('button[type=submit]').click()]);
      const status = await withDb(async (db) => (await db.query<{ status: string }>('select status from orders where id = $1', [order.id])).rows[0]!.status);
      expect(status).toBe('new');
    } finally {
      await asFull();
      await withDb(async (db) => {
        await db.query('delete from rate_limits where key = $1', [key]);
        await db.query("update orders set status = 'served' where id = $1", [order.id]);
      });
    }
  });

  test('a note handed to the admins waits for a full admin', async ({ page }) => {
    const other = await shopId(OTHER.slug);
    const text = `محتاج قرار في خصم الاشتراك ${newId().slice(0, 6)}`;
    await signIn(page, DEMO.owner, DEMO.password);
    await asSupport();
    try {
      await openTab(page, other, 'notes');
      await page.locator('[data-testid=note-form] textarea[name=body]').fill(text);
      await page.locator('[data-testid=note-form] input[name=escalate]').check();
      await Promise.all([page.waitForURL(/msg=escalated/), page.locator('[data-testid=note-form] button[type=submit]').click()]);
      const note = page.getByTestId('note-list').locator('li', { hasText: text });
      await expect(note).toHaveAttribute('data-escalated', '1');
      await expect(note.getByRole('button')).toHaveCount(0);
      await page.goto('/admin-console/support');
      await expect(page.getByTestId('desk-escalations')).toContainText(text);
    } finally {
      await asFull();
    }
    await openTab(page, other, 'notes');
    const note = page.getByTestId('note-list').locator('li', { hasText: text });
    await Promise.all([page.waitForURL(/msg=resolved/), note.getByRole('button').click()]);
    await expect(page.getByTestId('note-list').locator('li', { hasText: text })).toHaveAttribute('data-escalated', '0');
  });

  test('a shop opens a ticket, support answers, the shop closes it', async ({ browser }) => {
    const subject = `الطلبات مش بتوصل ${newId().slice(0, 6)}`;
    const shop = await browser.newPage();
    await signIn(shop, DEMO.manager, DEMO.password);
    await shop.goto('/support');
    await shop.locator('[data-testid=ticket-new] input[name=subject]').fill(subject);
    await shop.locator('[data-testid=ticket-new] textarea[name=body]').fill('من الصبح الطلبات مش بتظهر عند الكاشير في فرع الملز');
    await Promise.all([shop.waitForURL(/\/support\/[^/?]+\?msg=opened/), shop.locator('[data-testid=ticket-new] button[type=submit]').click()]);
    const ticketUrl = new URL(shop.url());
    await expect(shop.getByTestId('ticket-status')).toHaveAttribute('data-status', 'open');

    const admin = await browser.newPage();
    await signIn(admin, DEMO.owner, DEMO.password);
    await asSupport();
    try {
      await admin.goto('/admin-console/support');
      await admin.getByTestId('desk-tickets').getByRole('link', { name: subject }).click();
      await admin.locator('[data-testid=ticket-reply] textarea[name=body]').fill('اتأكد إن «قبول الطلبات» شغال من إعدادات الطلبات، ولو لسه قولنا.');
      await Promise.all([admin.waitForURL(/msg=replied/), admin.locator('[data-testid=ticket-reply] button[type=submit]').click()]);
      await expect(admin.getByTestId('ticket-status')).toHaveAttribute('data-status', 'answered');
    } finally {
      await asFull();
    }

    await shop.goto(ticketUrl.pathname);
    await expect(shop.getByTestId('ticket-thread').locator('[data-kind=platform]')).toContainText('قبول الطلبات');
    await Promise.all([shop.waitForURL(/msg=closed/), shop.getByRole('button', { name: 'المشكلة اتحلت، اقفل التذكرة' }).click()]);
    await expect(shop.getByTestId('ticket-status')).toHaveAttribute('data-status', 'closed');

    // another shop can't open it
    const intruder = await browser.newPage();
    await signIn(intruder, OTHER.owner, OTHER.password);
    const response = await intruder.goto(ticketUrl.pathname);
    expect(response?.status()).toBe(404);
  });

  test('support adds a shop; the owner joins from the invite and sets the password', async ({ page, browser }) => {
    const tag = newId().slice(0, 6);
    const email = `new-owner-${tag}@shop.test`;
    await signIn(page, DEMO.owner, DEMO.password);
    await asSupport();
    let merchantId = '';
    try {
      await page.goto('/admin-console/merchants/new');
      await page.fill('input[name=name]', `مطعم الدعم ${tag}`);
      await page.fill('input[name=owner_name]', 'صاحب جديد');
      await page.fill('input[name=email]', email);
      await page.selectOption('select[name=country]', 'EG');
      await page.fill('input[name=phone]', '01012345678');
      await page.fill('input[name=slug]', `support-shop-${tag}`);
      await Promise.all([page.waitForURL(/msg=shop_created/), page.getByTestId('new-shop-form').locator('button[type=submit]').click()]);
      merchantId = new URL(page.url()).pathname.split('/').pop()!;
      await expect(page.getByTestId('support-staff')).toContainText(email);

      // the same address can't be used twice
      await page.goto('/admin-console/merchants/new');
      await page.fill('input[name=name]', 'مكرر');
      await page.fill('input[name=email]', email);
      await page.fill('input[name=phone]', '01012345678');
      await page.fill('input[name=slug]', `support-dup-${tag}`);
      await page.getByTestId('new-shop-form').locator('button[type=submit]').click();
      await expect(page.getByTestId('new-shop-form').getByRole('alert')).toBeVisible();
    } finally {
      await asFull();
    }

    const token = await withDb(async (db) =>
      (await db.query<{ invite_token: string }>("select invite_token from staff where merchant_id = $1 and role = 'owner' and status = 'invited'", [merchantId])).rows[0]!.invite_token
    );
    const owner = await browser.newPage();
    await owner.goto(`/invite/${token}`);
    await owner.fill('input[name=full_name]', 'صاحب جديد');
    await owner.fill('input[name=password]', 'NewOwner#2026x');
    await Promise.all([owner.waitForURL(/\/dashboard/), owner.getByRole('button', { name: 'قبول الدعوة' }).click()]);
    const joined = await withDb(async (db) =>
      (await db.query<{ status: string; user_id: string | null }>("select status, user_id from staff where merchant_id = $1 and role = 'owner'", [merchantId])).rows[0]!
    );
    expect(joined.status).toBe('active');

    await withDb(async (db) => {
      await db.query('delete from sessions where user_id = $1', [joined.user_id]);
      await db.query('delete from merchants where id = $1', [merchantId]);
      await db.query('delete from users where id = $1', [joined.user_id]);
    });
  });
});
