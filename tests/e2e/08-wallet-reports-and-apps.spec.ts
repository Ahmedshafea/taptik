import { expect, test } from '@playwright/test';
import { DEMO, newId, tablePath, withDb } from './db';
import { signIn } from './helpers';

test.describe('wallet win-back message', () => {
  test('the owner turns on «we miss you»; the hourly run picks wallet cards away long enough, once a month', async ({ page, request }) => {
    const merchant = await withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
    const cards = await withDb(async (db) => (await db.query<{ id: string; last_visit_at: string | null }>('select id, last_visit_at from cards where merchant_id = $1 order by id limit 3', [merchant.id])).rows);
    const messageId = newId();
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    // a zone where it is now past 11 o'clock, so the run is due
    let offset = 14 - new Date().getUTCHours();
    if (offset > 14) offset -= 24;
    if (offset < -12) offset += 24;
    const zone = offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
    try {
      await withDb(async (db) => {
        // three wallet cards: two away 40 days (one already told 10 days ago), one here yesterday
        await db.query('update cards set wallet_object_id = $1, last_visit_at = $2 where id = $3', ['e2e.wb-a', daysAgo(40), cards[0]!.id]);
        await db.query('update cards set wallet_object_id = $1, last_visit_at = $2 where id = $3', ['e2e.wb-b', daysAgo(40), cards[1]!.id]);
        await db.query('update cards set wallet_object_id = $1, last_visit_at = $2 where id = $3', ['e2e.wb-c', daysAgo(1), cards[2]!.id]);
        await db.query(`insert into wallet_messages (id, merchant_id, header, body, notify, created_at, kind, audience_days) values ($1, $2, 'وحشتنا', 'تعالى', 1, $3, 'winback', 30)`, [messageId, merchant.id, daysAgo(10)]);
        await db.query(
          `insert into wallet_message_deliveries (id, merchant_id, message_id, card_id, object_id, status, sent_at, created_at, updated_at) values ($1, $2, $3, $4, 'e2e.wb-a', 'sent', $5, $5, $5)`,
          [newId(), merchant.id, messageId, cards[0]!.id, daysAgo(10)]
        );
        await db.query('update merchants set timezone = $1 where id = $2', [zone, merchant.id]);
        // the same cards with a phone that turned notifications on (when push is set up, as in CI)
        for (const [index, card] of cards.entries()) {
          await db.query(
            `insert into push_subscriptions (id, merchant_id, card_id, endpoint, p256dh, auth, created_at) values ($1, $2, $3, $4, 'k', 'a', now()::text)`,
            [newId(), merchant.id, card.id, `https://push.invalid/e2e-winback-${index}`]
          );
        }
      });

      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/messages');
      const box = page.getByTestId('winback');
      await expect(box.getByTestId('winback-away')).toContainText('2');
      await box.getByTestId('winback-enabled').check();
      await box.locator('input[name=winback_days]').fill('30');
      await Promise.all([page.waitForURL(/winback_saved/), box.getByRole('button', { name: 'احفظ' }).click()]);
      const stored = await withDb(async (db) => JSON.parse((await db.query<{ s: string }>('select app_settings as s from merchants where id = $1', [merchant.id])).rows[0]!.s).winback);
      expect(stored).toMatchObject({ enabled: true, days: 30 });

      const run = await (await request.get('/api/cron/digest-hourly/12')).json();
      const mine = (run.winback as { merchantId: string; status: string; cards: number }[]).find((entry) => entry.merchantId === merchant.id);
      // the one card due: counted when nothing can send yet, queued when push is set up
      expect(mine?.cards).toBe(1);
      expect(['not_configured', 'queued']).toContain(mine?.status);
    } finally {
      await withDb(async (db) => {
        await db.query('delete from wallet_messages where id = $1', [messageId]);
        await db.query(`delete from wallet_messages where merchant_id = $1 and kind = 'winback'`, [merchant.id]);
        await db.query(`delete from push_subscriptions where endpoint like 'https://push.invalid/e2e-winback-%'`);
        for (const card of cards) await db.query('update cards set wallet_object_id = null, last_visit_at = $1 where id = $2', [card.last_visit_at, card.id]);
        await db.query('update merchants set app_settings = $1, timezone = $2 where id = $3', [merchant.app_settings, merchant.timezone, merchant.id]);
      });
    }
  });
});

test.describe('my orders on the menu', () => {
  test('a guest who left the order page finds the order again on the menu, with its status and receipt', async ({ page }) => {
    await page.goto(`/m/${DEMO.menuSlug}`);
    await expect(page.getByTestId('my-orders')).toHaveCount(0);

    // ordered at a table, then the guest leaves the order page
    await page.goto(await tablePath(DEMO.menuSlug, '6'));
    await page.getByRole('button', { name: /أضف|إضافة/ }).first().click();
    const sheetAdd = page.getByRole('button', { name: /أضف للسلة/ });
    if (await sheetAdd.first().isVisible().catch(() => false)) await sheetAdd.first().click();
    await page.getByRole('button', { name: /عرض السلة/ }).first().click();
    await page.getByRole('button', { name: /كمّل الطلب/ }).first().click();
    await Promise.all([page.waitForURL(/\/order\/[a-f0-9]{32}/, { timeout: 30_000 }), page.getByRole('button', { name: /إرسال الطلب/ }).click()]);
    const token = page.url().match(/\/order\/([a-f0-9]{32})/)![1]!;

    // back on the menu later: the bar shows the order and where it stands
    await page.goto(`/m/${DEMO.menuSlug}`);
    await expect(page.getByTestId('my-order-bar')).toBeVisible();
    await expect(page.getByTestId('my-order-status')).toHaveText('جديد');
    await withDb((db) => db.query(`update orders set status = 'preparing' where tracking_token = $1`, [token]));
    await page.reload();
    await expect(page.getByTestId('my-order-status')).toHaveText('قيد التحضير');

    await page.getByTestId('my-orders-open').click();
    const row = page.getByTestId('my-orders-row').first();
    await expect(row.getByTestId('my-orders-receipt')).toHaveAttribute('href', new RegExp(`/order/${token}/receipt\\?auto=1$`));
    await row.getByTestId('my-orders-view').click();
    await page.waitForURL(new RegExp(`/order/${token}$`));

    // once it is served the bar goes after a while; «my orders» stays
    await withDb((db) => db.query(`update orders set status = 'served', paid_at = now()::text, created_at = $1 where tracking_token = $2`, [new Date(Date.now() - 3 * 3600_000).toISOString(), token]));
    await page.goto(`/m/${DEMO.menuSlug}`);
    await expect(page.getByTestId('my-orders-open')).toBeVisible();
    await expect(page.getByTestId('my-order-bar')).toHaveCount(0);
  });
});

test.describe('wallet button switch and card notifications', () => {
  test('the platform admin hides or shows «Add to Google Wallet» for customers', async ({ page }) => {
    const before = await withDb(async (db) => (await db.query<{ value: string }>(`select value from platform_settings where key = 'wallet_button_public'`)).rows[0]?.value ?? null);
    try {
      await withDb((db) => db.query(`delete from platform_settings where key = 'wallet_button_public'`));
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/admin-console/settings?tab=advanced');
      const panel = page.getByTestId('wallet-button-switch');
      await expect(panel).toContainText('مقفولة دلوقتي');
      // while it's off no shop page speaks of the Wallet
      await page.goto('/messages');
      await expect(page.locator('main')).not.toContainText('Wallet');
      await expect(page.locator('main')).not.toContainText('المحفظة');
      await expect(page.locator('nav').first()).not.toContainText('المحفظة');
      await page.goto('/admin-console/settings?tab=advanced');
      await panel.getByRole('button', { name: 'شغّلها للكل' }).click();
      await expect(page.getByTestId('wallet-button-switch')).toContainText('شغالة');
      await expect.poll(async () => withDb(async (db) => (await db.query<{ value: string }>(`select value from platform_settings where key = 'wallet_button_public'`)).rows[0]?.value)).toBe('1');
      await page.getByTestId('wallet-button-switch').getByRole('button', { name: 'اقفلها' }).click();
      await expect(page.getByTestId('wallet-button-switch')).toContainText('مقفولة دلوقتي');
    } finally {
      await withDb(async (db) => {
        await db.query(`delete from platform_settings where key = 'wallet_button_public'`);
        if (before !== null) await db.query(`insert into platform_settings (key, label, value, is_secret, updated_at) values ('wallet_button_public', 'x', $1, 0, now()::text)`, [before]);
      });
    }
  });

  test('the card offers notifications, and a phone subscription is kept and removed', async ({ page, request }) => {
    const card = await withDb(async (db) =>
      (await db.query<{ id: string; card_code: string }>(`select c.id, c.card_code from cards c join merchants m on m.id = c.merchant_id where m.slug = 'al-waha-demo' and c.card_code is not null limit 1`)).rows[0]!
    );
    // (the browser here can't reach a real push service, so the phone's side is sent as it would be)
    const subscription = { endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${Date.now()}`, keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } };
    try {
      await page.context().grantPermissions(['notifications']);
      await page.goto(`/card/${card.card_code}`);
      await expect(page.getByTestId('push-turn-on').or(page.getByTestId('push-denied'))).toBeVisible();

      expect((await request.post('/api/push', { data: { code: card.card_code, subscription } })).status()).toBe(200);
      await expect.poll(async () => withDb(async (db) => (await db.query('select 1 from push_subscriptions where card_id = $1', [card.id])).rowCount)).toBe(1);
      // the same phone again: still one row
      await request.post('/api/push', { data: { code: card.card_code, subscription } });
      await expect.poll(async () => withDb(async (db) => (await db.query('select 1 from push_subscriptions where card_id = $1', [card.id])).rowCount)).toBe(1);
      // a made-up card or a non-https address is refused
      expect((await request.post('/api/push', { data: { code: 'f'.repeat(48), subscription } })).status()).toBe(404);
      expect((await request.post('/api/push', { data: { code: card.card_code, subscription: { ...subscription, endpoint: 'http://evil.test/x' } } })).status()).toBe(400);

      await request.delete('/api/push', { data: { endpoint: subscription.endpoint } });
      await expect.poll(async () => withDb(async (db) => (await db.query('select 1 from push_subscriptions where card_id = $1', [card.id])).rowCount)).toBe(0);
    } finally {
      await withDb((db) => db.query('delete from push_subscriptions where card_id = $1', [card.id]));
    }
  });
});

test.describe('shop reports and platform shop tracking', () => {
  test('the owner reads the reports: totals, modes, items and the delivery area of a new order', async ({ page, browser }) => {
    const merchant = await withDb(async (db) => (await db.query<{ id: string; app_settings: string | null }>(`select id, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
    const zone = `حي التقارير ${Date.now().toString(36)}`;
    const phone = `0553${String(Date.now()).slice(-6)}`;
    const settings = JSON.parse(merchant.app_settings || '{}');
    await withDb((db) =>
      db.query('update merchants set app_settings = $1 where id = $2', [
        JSON.stringify({ ...settings, menu: { ...(settings.menu ?? {}), ordersEnabled: true, deliveryEnabled: true, deliveryFee: 15, deliveryMin: 0, opensAt: '', closesAt: '', weekHours: null, deliveryZones: [] } }),
        merchant.id,
      ])
    );
    try {
      // the area is added from the order settings (which also refreshes the menu)
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders/settings');
      const zones = page.getByTestId('delivery-zones');
      await zones.getByTestId('zone-add').click();
      await zones.getByTestId('zone-row').last().locator('input').nth(0).fill(zone);
      await zones.getByTestId('zone-row').last().locator('input').nth(1).fill('10');
      await page.getByTestId('orders-settings').getByRole('button', { name: /حفظ/ }).first().click();
      await expect.poll(async () => withDb(async (db) => (await db.query<{ s: string }>('select app_settings as s from merchants where id = $1', [merchant.id])).rows[0]!.s.includes(zone))).toBe(true);

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await guest.getByRole('button', { name: 'دليفري' }).click();
      await guest.getByTestId('delivery-zone').selectOption(zone);
      await guest.locator('input[name=customer_name]').fill('ضيف التقارير');
      await guest.locator('input[name=customer_phone]').fill(phone);
      await guest.locator('input[name=delivery_street]').fill('شارع التقارير');
      await guest.locator('input[name=delivery_floor]').fill('الدور 1');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await guest.close();
      expect(await withDb(async (db) => (await db.query<{ z: string }>('select delivery_zone as z from orders where merchant_id = $1 and customer_phone = $2', [merchant.id, phone])).rows[0]?.z)).toBe(zone);

      await page.goto('/reports?period=7');
      await expect(page.getByTestId('report-totals')).toBeVisible();
      await expect(page.getByTestId('report-zones')).toContainText(zone);
      await expect(page.getByTestId('report-modes')).toContainText('دليفري');
      await expect(page.getByTestId('report-items')).toContainText('لاتيه');
      await expect(page.getByTestId('report-heat')).toBeVisible();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from orders where merchant_id = $1 and customer_phone = $2', [merchant.id, phone]);
        await db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]);
      });
    }
  });

  test('the platform admin sees every shop against its plan limits, and downloads the table', async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto('/admin-console/usage');
    const row = page.getByTestId('usage-row').filter({ hasText: 'مقهى الواحة' });
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId('usage-branches')).toBeVisible();
    await page.getByTestId('usage-filter-idle').click();
    await expect(page).toHaveURL(/f=idle/);
    const download = await page.request.get('/admin-console/usage/export');
    expect(download.headers()['content-type']).toContain('text/csv');
    expect(await download.text()).toContain('مقهى الواحة');
  });
});

test.describe('loyalty rewards while ordering', () => {
  test('a guest with a full stamp card gets the reward item free, held until served, and the cashier sees it', async ({ page, browser }) => {
    const ids = await withDb(async (db) => {
      const merchant = (await db.query<{ id: string; app_settings: string | null }>(`select id, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!;
      const card = (await db.query<{ id: string; card_code: string; stamps: number; program_id: string; card_number: string }>(
        `select c.id, c.card_code, c.stamps, c.program_id, c.card_number from cards c join programs p on p.id = c.program_id
          where c.merchant_id = $1 and p.type = 'stamps' and c.status = 'active' and c.card_code is not null limit 1`,
        [merchant.id]
      )).rows[0]!;
      const program = (await db.query<{ stamps_required: number; reward_kind: string | null; reward_item_id: string | null }>('select stamps_required, reward_kind, reward_item_id from programs where id = $1', [card.program_id])).rows[0]!;
      const latte = (await db.query<{ id: string; price: string }>(`select id, price from menu_items where merchant_id = $1 and name_ar = 'لاتيه' limit 1`, [merchant.id])).rows[0]!;
      return { merchant, card, program, latte };
    });
    const { merchant, card, program, latte } = ids;
    let orderId = '';
    try {
      await withDb(async (db) => {
        await db.query(`update programs set reward_kind = 'item', reward_item_id = $1, reward_section_id = null, reward_value = null where id = $2`, [latte.id, card.program_id]);
        await db.query('update cards set stamps = $1 where id = $2', [program.stamps_required, card.id]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '9' and status not in ('served', 'cancelled')`, [merchant.id]);
        // the suite's earlier orders count against the per-address order limit
        await db.query('delete from rate_limits');
      });

      // the phone has the card saved (as its card page does)
      const context = await browser.newContext();
      await context.addInitScript(([key, code]) => window.localStorage.setItem(key, code), [`taptik-card:${merchant.id}`, card.card_code] as const);
      const guest = await context.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '9'));
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const rewards = guest.getByTestId('cart-rewards');
      await expect(rewards).toBeVisible();
      await rewards.getByTestId('cart-reward-use').first().click();
      await expect(guest.getByTestId('cart-reward-discount')).toContainText(String(Math.round(Number(latte.price))));
      await Promise.all([guest.waitForURL(/\/order\/[a-f0-9]{32}/, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await expect(guest.getByTestId('track-reward')).toBeVisible();
      await context.close();

      const order = await withDb(async (db) =>
        (await db.query<{ id: string; reward_status: string; reward_stamps: number; reward_discount: string }>(
          `select id, reward_status, reward_stamps, reward_discount from orders where merchant_id = $1 and reward_card_id = $2 order by created_at desc limit 1`,
          [merchant.id, card.id]
        )).rows[0]!
      );
      orderId = order.id;
      expect(order.reward_status).toBe('held');
      expect(Number(order.reward_stamps)).toBe(program.stamps_required);
      expect(Number(order.reward_discount)).toBeCloseTo(Number(latte.price), 2);

      // the cashier sees the reward on the card, and the held stamps can't be redeemed again
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto(`/cashier?q=${encodeURIComponent(card.card_number)}`);
      await expect(page.getByTestId('cashier-reward-orders')).toContainText('محجوزة');

      // served: the stamps come off the card
      await withDb((db) => db.query(`update orders set status = 'ready' where id = $1`, [orderId]));
      await page.goto('/orders');
      await page.locator(`form:has(input[name=id][value="${orderId}"]):has(input[name=status][value=served])`).first().getByRole('button').click();
      await expect.poll(async () => withDb(async (db) => (await db.query<{ s: string }>('select reward_status as s from orders where id = $1', [orderId])).rows[0]!.s)).toBe('used');
      const after = await withDb(async (db) => (await db.query<{ stamps: number }>('select stamps from cards where id = $1', [card.id])).rows[0]!.stamps);
      expect(Number(after)).toBeLessThan(program.stamps_required);
    } finally {
      await withDb(async (db) => {
        if (orderId) await db.query(`update orders set status = 'served' where id = $1`, [orderId]);
        await db.query('update programs set reward_kind = $1, reward_item_id = $2 where id = $3', [program.reward_kind, program.reward_item_id, card.program_id]);
        await db.query('update cards set stamps = $1 where id = $2', [card.stamps, card.id]);
      });
    }
  });
});

test.describe('installable apps', () => {
  test('each menu installs as the restaurant’s own app, and the dashboard as TapTik', async ({ page, request }) => {
    await page.goto(`/m/${DEMO.menuSlug}`);
    const href = await page.locator('link[rel=manifest]').getAttribute('href');
    expect(href).toBe(`/m/${DEMO.menuSlug}/manifest.webmanifest`);
    const manifest = await (await request.get(href!)).json();
    expect(manifest.name).toBe('مقهى الواحة');
    expect(manifest.scope).toBe(`/m/${DEMO.menuSlug}`);
    expect(manifest.start_url).toContain(`/m/${DEMO.menuSlug}`);
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThan(0);
    const icon = await request.get(manifest.icons[0].src);
    expect(icon.ok()).toBe(true);
    expect(icon.headers()['content-type']).toContain('image/png');

    const app = await (await request.get('/app.webmanifest')).json();
    expect(app.name).toBe('TapTik');
    expect(app.start_url).toContain('/dashboard');
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto('/dashboard');
    expect(await page.locator('link[rel=manifest]').getAttribute('href')).toBe('/app.webmanifest');
  });
});
