import { expect, test } from '@playwright/test';
import { DEMO, withDb } from './db';
import { signIn } from './helpers';

/* After ordering, the guest can send the order to the shop's WhatsApp from their own. */
test('the order page offers the order on WhatsApp: delivery and pickup by default, tables when the shop says so', async ({ page, browser }) => {
  const stamp = Date.now();
  const pickup = `e2e-wa-pickup-${stamp}`;
  const table = `e2e-wa-table-${stamp}`;
  const tokens = await withDb(async (db) => {
    const row = (await db.query<{ merchant_id: string; branch_id: string }>(
      `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
      [DEMO.cashier]
    )).rows[0]!;
    for (const [id, mode, label, number] of [[pickup, 'pickup', null, 960001], [table, 'dine_in', '4', 960002]] as const) {
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, table_label, customer_name, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, 'سارة', 'new', 29, md5($1), now(), now())`,
        [id, row.merchant_id, row.branch_id, number, mode, label]
      );
      await db.query(
        `insert into order_items (id, order_id, merchant_id, name_ar, unit_price, qty, seq) values ($1, $2, $3, 'بيتزا مارغريتا', 12, 2, 1)`,
        [`${id}-1`, id, row.merchant_id]
      );
    }
    const rows = (await db.query<{ id: string; tracking_token: string }>('select id, tracking_token from orders where id = any($1)', [[pickup, table]])).rows;
    return Object.fromEntries(rows.map((r) => [r.id, r.tracking_token]));
  });

  try {
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto('/orders/settings');
    await page.fill('input[name=whatsappNumber]', '+201012345678');
    await Promise.all([page.waitForURL(/saved=1/), page.locator('[data-testid=whatsapp-orders]').locator('xpath=ancestor::form').locator('button[type=submit]').click()]);

    const guest = await browser.newPage();
    await guest.goto(`/m/al-waha-malaz/order/${tokens[pickup]}`);
    const send = guest.getByTestId('wa-send');
    const href = (await send.getAttribute('href'))!;
    expect(href.startsWith('https://wa.me/201012345678?text=')).toBe(true);
    const text = decodeURIComponent(href.split('?text=')[1]!);
    expect(text).toContain('رقم الطلب: *#960001*');
    expect(text).toContain('2× بيتزا مارغريتا');
    expect(text).toContain('🛍️ استلام من الفرع');
    await expect(guest.getByTestId('wa-preview')).toContainText('بيتزا مارغريتا');

    // a table order: not by default
    await guest.goto(`/m/al-waha-malaz/order/${tokens[table]}`);
    await expect(guest.getByTestId('wa-send')).toHaveCount(0);

    await page.goto('/orders/settings');
    await page.locator('input[name=whatsappOrders][value=all]').check();
    await Promise.all([page.waitForURL(/saved=1/), page.locator('[data-testid=whatsapp-orders]').locator('xpath=ancestor::form').locator('button[type=submit]').click()]);
    await guest.reload();
    await expect(guest.getByTestId('wa-send')).toBeVisible();
    expect(decodeURIComponent((await guest.getByTestId('wa-send').getAttribute('href'))!)).toContain('🍽️ ترابيزة 4');
  } finally {
    await page.goto('/orders/settings');
    await page.fill('input[name=whatsappNumber]', '');
    await page.locator('input[name=whatsappOrders][value=takeaway]').check();
    await page.locator('[data-testid=whatsapp-orders]').locator('xpath=ancestor::form').locator('button[type=submit]').click();
    await page.waitForURL(/saved=1/);
    await withDb((db) => db.query('delete from orders where id = any($1)', [[pickup, table]]));
  }
});
