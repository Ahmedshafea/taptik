import { expect, test } from '@playwright/test';
import { DEMO, tablePath, withDb } from './db';
import { signIn } from './helpers';

test.describe('VAT and service', () => {
  test('a dine-in order adds service and VAT, and the guest sees them before sending', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) =>
      (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id
    );
    const saved = await withDb(async (db) =>
      (await db.query<{ app_settings: string | null }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings
    );
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, taxRate: 14, serviceRate: 12, chargesIncluded: false };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));

    try {
      await page.goto(await tablePath(DEMO.menuSlug, '1'));
      await page.getByRole('button', { name: /أضف|إضافة/ }).first().click();
      const sheetAdd = page.getByRole('button', { name: /أضف للسلة/ });
      if (await sheetAdd.first().isVisible().catch(() => false)) await sheetAdd.first().click();
      await page.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(page.getByTestId('charges-note').first()).toContainText('12%');
      await expect(page.getByTestId('charges-note').first()).toContainText('14%');
      await page.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await expect(page.getByTestId('cart-service')).toContainText('12%');
      await expect(page.getByTestId('cart-tax')).toContainText('14%');
      const name = page.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الضريبة');
      await Promise.all([
        page.waitForURL(/\/order\//, { timeout: 30_000 }),
        page.getByRole('button', { name: /إرسال الطلب/ }).click(),
      ]);

      const order = await withDb(async (db) =>
        (await db.query(
          `select o.id, o.mode, o.total::float as total, o.service_amount::float as service, o.tax_amount::float as tax,
                  o.service_rate::float as service_rate, o.tax_rate::float as tax_rate,
                  (select sum(unit_price * qty)::float from order_items where order_id = o.id) as subtotal
             from orders o where o.merchant_id = $1 order by o.created_at desc limit 1`,
          [merchantId]
        )).rows[0]
      );
      const round = (value: number) => Math.round(value * 100) / 100;
      const service = round(order.subtotal * 0.12);
      const tax = round((order.subtotal + service) * 0.14);
      expect(order.mode).toBe('dine_in');
      expect([order.service_rate, order.tax_rate]).toEqual([12, 14]);
      expect(order.service).toBeCloseTo(service, 2);
      expect(order.tax).toBeCloseTo(tax, 2);
      expect(order.total).toBeCloseTo(round(order.subtotal + service + tax), 2);
      // the guest's tracking page lists them too
      await expect(page.getByTestId('track-charges')).toContainText('14%');
      // "print the receipt" opens the order as a till receipt, not the page
      const receiptHref = await page.getByTestId('print-button').getAttribute('href');
      expect(receiptHref).toMatch(/\/receipt\?auto=1$/);
      await page.goto(receiptHref!.replace('?auto=1', ''));
      await expect(page.getByTestId('receipt')).toBeVisible();
      await expect(page.getByTestId('receipt-charges')).toContainText('14%');

      // a later change in the settings never changes an order already placed
      settings.menu.taxRate = 0;
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
      const staff = await browser.newPage();
      await signIn(staff, DEMO.manager, DEMO.password);
      await staff.goto(`/receipt/${order.id}`);
      await expect(staff.getByTestId('receipt-charges')).toContainText('14%');
      await staff.close();
    } finally {
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]));
    }
  });
});

test.describe('table bills', () => {
  test('a table asks for the bill, the cashier sees it as one bill and closes it', async ({ page, browser }) => {
    const table = '3';
    const merchantId = await withDb(async (db) =>
      (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id
    );
    // start from a table with no open bill
    await withDb((db) =>
      db.query(`update orders set paid_at = coalesce(paid_at, now()::text), status = 'served' where merchant_id = $1 and table_label = $2 and status <> 'cancelled'`, [merchantId, table])
    );
    await withDb((db) => db.query(`update waiter_calls set status = 'done' where merchant_id = $1 and table_label = $2`, [merchantId, table]));

    // the guests order at table 3, then ask for the bill from their order page
    await page.goto(await tablePath(DEMO.menuSlug, table));
    await page.getByRole('button', { name: /أضف|إضافة/ }).first().click();
    const sheetAdd = page.getByRole('button', { name: /أضف للسلة/ });
    if (await sheetAdd.first().isVisible().catch(() => false)) await sheetAdd.first().click();
    await page.getByRole('button', { name: /عرض السلة/ }).first().click();
    await page.getByRole('button', { name: /كمّل الطلب/ }).first().click();
    await Promise.all([page.waitForURL(/\/order\//, { timeout: 30_000 }), page.getByRole('button', { name: /إرسال الطلب/ }).click()]);
    const trackUrl = page.url();
    await page.getByTestId('request-bill').click();
    await expect(page.getByTestId('request-bill')).toContainText('طلبنا الحساب');

    const order = await withDb(async (db) =>
      (await db.query(
        `select id, total::float as total from orders where merchant_id = $1 and table_label = $2 and paid_at is null order by created_at desc limit 1`,
        [merchantId, table]
      )).rows[0]
    );

    // the cashier of that branch sees the request and the bill
    const staff = await browser.newPage();
    await signIn(staff, DEMO.cashier, DEMO.password);
    await staff.goto('/orders');
    await expect(staff.getByTestId('waiter-calls').locator('[data-kind=bill]').filter({ hasText: `ترابيزة ${table} ` })).toHaveCount(1);
    await staff.goto('/orders/tables');
    const bill = staff.locator(`[data-testid=table-bill][data-table="${table}"]`);
    await expect(bill.getByTestId('bill-requested')).toBeVisible();
    const shown = Number((await bill.getByTestId('bill-total').locator('dd').innerText()).replace(/,/g, '').match(/\d+(\.\d+)?/)?.[0]);
    expect(shown).toBeCloseTo(order.total, 2);

    // the printed bill opens
    const printHref = await bill.getByTestId('print-bill').getAttribute('href');
    await staff.goto(printHref!);
    await expect(staff.getByTestId('bill-receipt')).toContainText(`ترابيزة ${table}`);

    await staff.goto('/orders/tables');
    // the button waits for the page to be ready; Playwright's click waits for it to be enabled
    await staff.locator(`[data-testid=table-bill][data-table="${table}"]`).getByTestId('pay-cash').click();
    await expect(staff.getByTestId('bill-message')).toContainText(`ترابيزة ${table}`);
    await expect(staff.locator(`[data-testid=table-bill][data-table="${table}"]`)).toHaveCount(0);

    const stored = await withDb(async (db) =>
      (await db.query(
        `select paid_at, payment_method, paid_by,
                (select count(*)::int from waiter_calls where merchant_id = $1 and table_label = $2 and kind = 'bill' and status = 'open') as open_calls
           from orders where id = $3`,
        [merchantId, table, order.id]
      )).rows[0]
    );
    expect(stored.paid_at).toBeTruthy();
    expect(stored.payment_method).toBe('cash');
    expect(stored.paid_by).toBeTruthy();
    expect(stored.open_calls).toBe(0);
    await staff.close();

    // the guests see it is paid
    await page.goto(trackUrl);
    await expect(page.getByTestId('bill-paid')).toBeVisible();
  });
});

test.describe('floor screen', () => {
  test('shows each table of the branch with its state and today\'s numbers', async ({ page, request, browser }) => {
    const merchantId = await withDb(async (db) =>
      (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id
    );
    const reset = () =>
      withDb(async (db) => {
        await db.query(`update orders set paid_at = coalesce(paid_at, now()::text), status = 'served' where merchant_id = $1 and table_label in ('7', '8') and status <> 'cancelled'`, [merchantId]);
        await db.query(`update waiter_calls set status = 'done' where merchant_id = $1 and table_label in ('7', '8')`, [merchantId]);
      });
    await reset();

    // table 7 orders and asks for the bill; table 8 only calls the waiter
    await page.goto(await tablePath(DEMO.menuSlug, '7'));
    await page.getByRole('button', { name: /أضف|إضافة/ }).first().click();
    const sheetAdd = page.getByRole('button', { name: /أضف للسلة/ });
    if (await sheetAdd.first().isVisible().catch(() => false)) await sheetAdd.first().click();
    await page.getByRole('button', { name: /عرض السلة/ }).first().click();
    await page.getByRole('button', { name: /كمّل الطلب/ }).first().click();
    await Promise.all([page.waitForURL(/\/order\//, { timeout: 30_000 }), page.getByRole('button', { name: /إرسال الطلب/ }).click()]);
    await page.getByTestId('request-bill').click();
    await expect(page.getByTestId('request-bill')).toContainText('طلبنا الحساب');
    const call = await request.post('/api/waiter-call', { form: { slug: DEMO.menuSlug, table: '8', back: `/m/${DEMO.menuSlug}` }, maxRedirects: 0 });
    expect(call.status()).toBe(303);

    try {
      const staff = await browser.newPage();
      await signIn(staff, DEMO.cashier, DEMO.password);
      await staff.goto('/orders/floor');
      const tile = (label: string) => staff.locator(`[data-testid=floor-table][data-table="${label}"]`);
      await expect(tile('7')).toHaveAttribute('data-state', 'bill');
      await expect(tile('8')).toHaveAttribute('data-state', 'waiter');
      await expect(tile('2')).toHaveAttribute('data-state', 'free');
      await expect(staff.getByTestId('floor-stats').locator('[data-stat=orders] dd')).not.toHaveText('0');
      // the busy table opens its bill
      await tile('7').getByRole('link').click();
      await expect(staff).toHaveURL(/\/orders\/tables/);
      await expect(staff.locator('[data-testid=table-bill][data-table="7"]')).toBeVisible();
      await staff.close();
    } finally {
      await reset();
    }
  });
});
