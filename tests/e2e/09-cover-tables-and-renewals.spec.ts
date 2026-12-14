import { expect, test, type APIRequestContext } from '@playwright/test';
import { DEMO, OTHER, hashPassword, newId, tablePath, withDb } from './db';
import { signIn } from './helpers';

test.describe('menu cover photo', () => {
  test('the owner picks the part of the cover that stays in view, or shows it whole', async ({ page }) => {
    const before = await withDb(async (db) => (await db.query<{ app_settings: string | null }>("select app_settings from merchants where slug = 'al-waha-demo'")).rows[0]?.app_settings ?? null);
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto('/menu/design#cover');
    // a 3:2 photo, uploaded through the real form
    const { default: sharp } = await import('sharp');
    const png = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#456789' } }).png().toBuffer();
    await page.setInputFiles('input[name=cover]', { name: 'cover.png', mimeType: 'image/png', buffer: png });
    await Promise.all([page.waitForURL(/saved=1/), page.locator('#cover form').first().locator('button[type=submit]').click()]);
    const pad = page.getByTestId('cover-focus-pad');
    await expect(pad).toBeVisible();
    await expect(page.getByTestId('cover-preview-phone')).toBeVisible();
    await expect(page.getByTestId('cover-preview-computer')).toBeVisible();

    // tap near the top: the crop moves there
    // (repeated until the page has hydrated and the tap registers)
    await expect(async () => {
      const box = (await pad.boundingBox())!;
      await pad.click({ position: { x: box.width * 0.5, y: box.height * 0.2 } });
      await expect(page.getByTestId('cover-look-save')).toBeEnabled({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await Promise.all([page.waitForURL(/saved=1/), page.getByTestId('cover-look-save').click()]);
    await page.goto(`/m/${DEMO.menuSlug}`);
    const cover = page.getByTestId('menu-cover').first();
    await expect(cover).toHaveAttribute('data-fit', 'crop');
    const position = await cover.evaluate((img) => (img as HTMLImageElement).style.objectPosition);
    expect(position).toMatch(/^50% (1[5-9]|2[0-5])%$/);

    // the whole photo instead
    await page.goto('/menu/design#cover');
    await expect(async () => {
      await page.getByTestId('cover-fit-full').check();
      await expect(page.getByTestId('cover-look-save')).toBeEnabled({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await Promise.all([page.waitForURL(/saved=1/), page.getByTestId('cover-look-save').click()]);
    await page.goto(`/m/${DEMO.menuSlug}`);
    await expect(page.getByTestId('menu-cover').first()).toHaveAttribute('data-fit', 'full');

    // leave the demo shop as it was
    await withDb((db) => db.query("update merchants set app_settings = $1 where slug = 'al-waha-demo'", [before]));
  });
});

test.describe('table links and shop owners', () => {
  test('only a table QR with its signed key joins (and shows) the order open at that table', async ({ browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>("select id from merchants where slug = 'al-waha-demo'")).rows[0]!.id);
    await withDb(async (db) => {
      await db.query("update orders set status = 'served' where merchant_id = $1 and table_label = '3' and status not in ('served', 'cancelled')", [merchantId]);
      await db.query('delete from rate_limits');
    });
    const signed = await tablePath(DEMO.menuSlug, '3');
    // sends one latte from the given address and returns the tracking address it lands on
    const order = async (path: string) => {
      const guest = await browser.newPage();
      await guest.goto(path);
      await guest.getByText(DEMO.item, { exact: true }).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const table = guest.locator('select[name=table_label]');
      if (await table.isVisible().catch(() => false)) await table.selectOption('3');
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الترابيزة');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      const url = new URL(guest.url()).pathname;
      await guest.close();
      return url;
    };

    const first = await order(signed);
    // the same table typed by hand, a made-up key, or the plain menu with the table picked: each is its own order
    const typed = await order(`/m/${DEMO.menuSlug}?table=3`);
    const forged = await order(`/m/${DEMO.menuSlug}?table=3&k=AAAAAAAAAAAAAAAA`);
    const picked = await order(`/m/${DEMO.menuSlug}`);
    expect(new Set([first, typed, forged, picked]).size).toBe(4);
    // the table's own QR again: joins the first order and lands on its page
    expect(await order(signed)).toBe(first);

    const open = await withDb(async (db) =>
      (await db.query<{ n: number }>("select count(*)::int as n from orders where merchant_id = $1 and table_label = '3' and status = 'new'", [merchantId])).rows[0]!.n
    );
    expect(open).toBe(4);
    await withDb((db) => db.query("update orders set status = 'served' where merchant_id = $1 and table_label = '3' and status = 'new'", [merchantId]));
  });

  test('the table QR page prints signed links', async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto('/menu/qr');
    const download = page.getByTestId('table-qr').locator('a').first();
    const href = decodeURIComponent((await download.getAttribute('href')) ?? '');
    expect(href).toMatch(/table=1&k=[A-Za-z0-9_-]{16}/);
  });

  test('a shop always keeps an active owner, even when two owners demote each other at once', async ({ browser }) => {
    const password = 'Second#Owner2026';
    const email = `second-owner-${Date.now()}@demo.local`;
    const ids = await withDb(async (db) => {
      const merchant = (await db.query<{ id: string }>("select id from merchants where slug = 'al-waha-demo'")).rows[0]!.id;
      const owner = (await db.query<{ id: string }>('select id from staff where merchant_id = $1 and email = $2', [merchant, DEMO.owner])).rows[0]!.id;
      const userId = newId();
      const second = newId();
      const time = new Date().toISOString();
      await db.query('insert into users (id, email, password_hash, full_name, created_at) values ($1, $2, $3, $4, $5)', [userId, email, hashPassword(password), 'مالك تاني', time]);
      await db.query(
        `insert into staff (id, merchant_id, user_id, email, full_name, role, status, is_platform_admin, invite_token, accepted_at, created_at, updated_at)
         values ($1, $2, $3, $4, 'مالك تاني', 'owner', 'active', 0, $5, $6, $6, $6)`,
        [second, merchant, userId, email, newId(), time]
      );
      return { merchant, owner, second, userId };
    });
    try {
      const first = await signIn(await browser.newPage(), DEMO.owner, DEMO.password);
      const other = await signIn(await browser.newPage(), email, password);
      await first.goto('/staff');
      await other.goto('/staff');
      // each owner turns the other into a manager, and both press save together
      await first.locator(`select[name="role_${ids.second}"]`).selectOption('manager');
      await other.locator(`select[name="role_${ids.owner}"]`).selectOption('manager');
      await Promise.all([
        first.waitForURL(/\/staff\?/).catch(() => undefined),
        other.waitForURL(/\/staff\?/).catch(() => undefined),
        first.locator('#staff-roles-form button[type=submit]').click(),
        other.locator('#staff-roles-form button[type=submit]').click(),
      ]);
      const owners = await withDb(async (db) =>
        (await db.query<{ n: number }>("select count(*)::int as n from staff where merchant_id = $1 and role = 'owner' and status = 'active'", [ids.merchant])).rows[0]!.n
      );
      expect(owners).toBeGreaterThanOrEqual(1);
    } finally {
      // the demo owner stays the owner for the other tests
      await withDb(async (db) => {
        await db.query("update staff set role = 'owner', status = 'active' where id = $1", [ids.owner]);
        await db.query('delete from sessions where user_id = $1', [ids.userId]);
        await db.query('delete from staff where id = $1', [ids.second]);
        await db.query('delete from users where id = $1', [ids.userId]);
      });
    }
  });

  test('only a full platform admin can enter a shop as its owner', async ({ page }) => {
    const otherShop = await withDb(async (db) => (await db.query<{ id: string }>('select id from merchants where slug = $1', [OTHER.slug])).rows[0]!.id);
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto(`/admin-console/merchants/${otherShop}`);
    await expect(page.getByRole('button', { name: 'ادخل كصاحب المطعم' })).toBeVisible();
    // the same admin as support staff: the button is gone (and the action needs a full admin)
    await withDb((db) => db.query("update staff set admin_role = 'support' where email = $1", [DEMO.owner]));
    try {
      await page.goto(`/admin-console/merchants/${otherShop}`);
      await expect(page.getByTestId('shop-tabs').or(page.locator('h1')).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'ادخل كصاحب المطعم' })).toHaveCount(0);
    } finally {
      await withDb((db) => db.query("update staff set admin_role = 'full' where email = $1", [DEMO.owner]));
    }
  });
});

test.describe('renewal reminders and scheduled jobs', () => {
  const DAY = 86_400_000;
  const shopId = () => withDb(async (db) => (await db.query<{ id: string }>("select id from merchants where slug = 'al-waha-demo'")).rows[0]!.id);
  // no saved card unless the test gives one: the transfer path then
  const setEnd = (merchantId: string, end: string, cardToken: string | null = null) =>
    withDb((db) =>
      db.query(`update subscriptions set status = 'active', current_period_end = $2, renewal_notice_for = null, card_token = $3 where merchant_id = $1`, [merchantId, end, cardToken])
    );
  const marker = (merchantId: string) =>
    withDb(async (db) => (await db.query<{ v: string | null }>('select renewal_notice_for as v from subscriptions where merchant_id = $1', [merchantId])).rows[0]?.v ?? null);
  const runBilling = async (request: APIRequestContext) => expect((await request.post('/api/cron/billing')).status()).toBe(200);

  test('transfer payment: reminders before the end and on the grace days after it, each once', async ({ request }) => {
    const merchantId = await shopId();
    const original = await withDb(async (db) => (await db.query('select current_period_end, renewal_notice_for, status from subscriptions where merchant_id = $1', [merchantId])).rows[0]);
    try {
      // 2.5 days left: the «3 days» reminder
      let end = new Date(Date.now() + 2.5 * DAY).toISOString();
      await setEnd(merchantId, end);
      await runBilling(request);
      expect(await marker(merchantId)).toBe(`${end}|3`);
      // a second run the same day sends nothing new
      await runBilling(request);
      expect(await marker(merchantId)).toBe(`${end}|3`);

      // ended 2 days ago (third day after the end): the first «after» reminder
      end = new Date(Date.now() - 2 * DAY).toISOString();
      await setEnd(merchantId, end);
      await runBilling(request);
      expect(await marker(merchantId)).toBe(`${end}|after-1`);

      // ended 4.5 days ago: the «day 4» one; never the older one again
      await withDb((db) => db.query('update subscriptions set current_period_end = $2 where merchant_id = $1', [merchantId, new Date(Date.now() - 4.5 * DAY).toISOString()]));
      end = new Date(Date.now() - 4.5 * DAY).toISOString();
      await withDb((db) => db.query('update subscriptions set current_period_end = $2, renewal_notice_for = $3 where merchant_id = $1', [merchantId, end, `${end}|after-1`]));
      await runBilling(request);
      expect(await marker(merchantId)).toBe(`${end}|after-4`);

      // past the grace days: nothing more
      end = new Date(Date.now() - 9 * DAY).toISOString();
      await setEnd(merchantId, end);
      await runBilling(request);
      expect(await marker(merchantId)).toBeNull();
    } finally {
      await withDb((db) =>
        db.query('update subscriptions set current_period_end = $2, renewal_notice_for = $3, status = $4 where merchant_id = $1', [
          merchantId,
          original.current_period_end,
          original.renewal_notice_for,
          original.status,
        ])
      );
    }
  });

  test('saved card: a heads-up a week before, then the card is charged and the period renewed', async ({ request }) => {
    test.setTimeout(120_000);
    const merchantId = await shopId();
    const original = await withDb(async (db) =>
      (await db.query('select current_period_end, renewal_notice_for, status, card_token from subscriptions where merchant_id = $1', [merchantId])).rows[0]
    );
    await withDb((db) =>
      db.query(
        `insert into platform_settings (key, label, value, is_secret, updated_at) values ('paymob_billing_mode', 'Paymob billing mode', 'saved_card', 0, $1)
         on conflict (key) do update set value = 'saved_card'`,
        [new Date().toISOString()]
      )
    );
    // the demo shop pays in SAR: give the plan a price there for this test
    const hadPrice = await withDb(async (db) => (await db.query("select 1 from plan_prices where plan_id = 'loyalty' and currency = 'SAR'")).rowCount);
    if (!hadPrice) await withDb((db) => db.query("insert into plan_prices (plan_id, currency, price) values ('loyalty', 'SAR', 99)"));
    try {
      let end = new Date(Date.now() + 6.5 * DAY).toISOString();
      await setEnd(merchantId, end, 'e2e-card-token');
      // the platform settings are cached for up to 30 seconds in a production build
      // (the online path names its reminders «reminder:<day>», the transfer path «whatsapp:<day>»)
      await expect
        .poll(async () => {
          await withDb((db) => db.query('update subscriptions set renewal_notice_for = null where merchant_id = $1', [merchantId]));
          const response = await request.post('/api/cron/billing');
          const results = ((await response.json()).results ?? []) as { merchantId: string; note?: string }[];
          return results.find((row) => row.merchantId === merchantId)?.note ?? null;
        }, { timeout: 60_000, intervals: [2_000, 5_000] })
        .toBe('reminder:7');
      expect(await marker(merchantId)).toBe(`${end}|7`);

      // 2.5 days left: the card is charged (a signed test callback here) and the period moves on
      end = new Date(Date.now() + 2.5 * DAY).toISOString();
      await setEnd(merchantId, end, 'e2e-card-token');
      await runBilling(request);
      const after = await withDb(async (db) => (await db.query<{ current_period_end: string }>('select current_period_end from subscriptions where merchant_id = $1', [merchantId])).rows[0]!);
      expect(new Date(after.current_period_end).getTime()).toBeGreaterThan(new Date(end).getTime() + 20 * DAY);
    } finally {
      await withDb(async (db) => {
        await db.query("delete from platform_settings where key = 'paymob_billing_mode'");
        if (!hadPrice) await db.query("delete from plan_prices where plan_id = 'loyalty' and currency = 'SAR'");
        await db.query('update subscriptions set current_period_end = $2, renewal_notice_for = $3, status = $4, card_token = $5 where merchant_id = $1', [
          merchantId,
          original.current_period_end,
          original.renewal_notice_for,
          original.status,
          original.card_token,
        ]);
      });
    }
  });

  test('the hourly job retries wallet sends and the daily job clears ended sign-ins', async ({ request }) => {
    const hourly = await request.post('/api/cron/digest-hourly/0');
    expect(hourly.status()).toBe(200);
    const body = await hourly.json();
    expect(body.retries).toHaveProperty('wallet');
    expect(body.retries).toHaveProperty('messages');
    expect(body.retries).toHaveProperty('push');

    const userId = await withDb(async (db) => (await db.query<{ id: string }>('select id from users where email = $1', [DEMO.manager])).rows[0]!.id);
    const old = `e2e-ended-${Date.now()}`;
    await withDb((db) =>
      db.query("insert into sessions (id, user_id, expires_at, created_at) values ($1, $2, '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z')", [old, userId])
    );
    const daily = await request.post('/api/cron/expiry');
    expect(daily.status()).toBe(200);
    expect((await daily.json()).cleaned.sessions).toBeGreaterThanOrEqual(1);
    const left = await withDb(async (db) => (await db.query('select 1 from sessions where id = $1', [old])).rowCount);
    expect(left).toBe(0);
  });
});
