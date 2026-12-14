import { createHash } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { DEMO, OTHER, hashPassword, newId, tablePath, withDb } from './db';

/**
 * Signs in through the real form; returns the page on wherever sign-in landed.
 * A platform admin is turned away from the shops' page and signs in on the console's own page.
 */
async function signIn(page: Page, email: string, password: string) {
  for (const path of ['/login', '/admin-console/login']) {
    await page.goto(path);
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', password);
    await Promise.all([
      page.waitForURL((url) => !url.pathname.endsWith('/login') || url.search.includes('use_console'), { timeout: 30_000 }),
      page.click('form[action="/api/login"] button[type=submit]'),
    ]);
    if (!page.url().includes('use_console')) return page;
  }
  return page;
}

/** Fills the add-ons group editor: its name and its choices, one table row each. */
async function fillGroup(editor: import('@playwright/test').Locator, name: string, options: [string, string?][]) {
  await editor.locator('input[name=name]').fill(name);
  for (const [index, [option, price]] of options.entries()) {
    if ((await editor.getByTestId('editor-row').count()) <= index) await editor.getByTestId('editor-add-row').click();
    const row = editor.getByTestId('editor-row').nth(index);
    await row.locator('input[name=opt_name]').fill(option);
    if (price) await row.locator('input[name=opt_price]').fill(price);
  }
}

async function status(request: APIRequestContext, path: string) {
  return (await request.get(path, { maxRedirects: 0 })).status();
}

test.describe('public pages', () => {
  test('a branch menu shows its items', async ({ page }) => {
    const response = await page.goto(`/m/${DEMO.menuSlug}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByText(DEMO.item).first()).toBeVisible();
    // the other shop's item never appears on this menu
    await expect(page.getByText(OTHER.item)).toHaveCount(0);
  });

  test('an unknown menu is a real 404', async ({ request }) => {
    expect(await status(request, '/m/no-such-menu-e2e')).toBe(404);
  });

  test('wallet images are drawn only for real programs', async ({ request }) => {
    expect(await status(request, '/api/wallet/stamp?program=not-a-program&count=3')).toBe(404);
    expect(await status(request, '/api/wallet/logo?program=not-a-program')).toBe(404);
    const programId = await withDb(async (db) => (await db.query<{ id: string }>('select id from programs limit 1')).rows[0]?.id);
    const stamp = await request.get(`/api/wallet/stamp?program=${programId}&count=3`);
    expect(stamp.status()).toBe(200);
    expect(stamp.headers()['content-type']).toBe('image/png');
  });

  test('an unknown image is a 404', async ({ request }) => {
    expect(await status(request, '/api/media/does-not-exist.webp')).toBe(404);
  });
});

test.describe('sign-in and roles', () => {
  test('the platform console has its own address and sign-in page', async ({ page, request }) => {
    // the old address is gone, and a signed-out visitor of the console gets the console's sign-in
    expect(await status(request, '/admin')).toBe(404);
    await page.goto('/admin-console/merchants');
    await expect(page).toHaveURL(/\/admin-console\/login\?next=/);
    await expect(page.getByTestId('admin-login')).toBeVisible();
    // a shop account is not let in there: the same answer as a wrong password
    await page.fill('input[name=email]', DEMO.manager);
    await page.fill('input[name=password]', DEMO.password);
    await page.click('form[action="/api/login"] button[type=submit]');
    await expect(page).toHaveURL(/\/admin-console\/login\?error=credentials/);
    // the admin is turned away from the shops' page, with a pointer to the console's page
    await page.goto('/login');
    await page.fill('input[name=email]', DEMO.owner);
    await page.fill('input[name=password]', DEMO.password);
    await page.click('form[action="/api/login"] button[type=submit]');
    await expect(page).toHaveURL(/\/login\?error=use_console/);
    // and gets in on the console's page, then signs out back to it
    await signIn(page, DEMO.owner, DEMO.password);
    await expect(page).toHaveURL(/\/admin-console$/);
    await page.request.post('/api/logout', { maxRedirects: 0 }).then((r) => expect(r.headers()['location']).toContain('/admin-console/login'));
  });

  test('the dashboard needs a session', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('a wrong password does not sign in', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[name=email]', DEMO.manager);
    await page.fill('input[name=password]', 'wrong-password');
    await page.click('form[action="/api/login"] button[type=submit]');
    await expect(page).toHaveURL(/\/login\?error=/);
  });

  test('the database keeps only a hash of the session token', async ({ page }) => {
    await signIn(page, DEMO.manager, DEMO.password);
    const cookie = (await page.context().cookies()).find((c) => c.name === 'loyalty_session');
    expect(cookie?.value).toBeTruthy();
    const token = cookie!.value;
    const rows = await withDb(async (db) => (await db.query<{ id: string }>('select id from sessions')).rows.map((r) => r.id));
    expect(rows).not.toContain(token);
    expect(rows).toContain(createHash('sha256').update(token).digest('hex'));

    // the sessions page marks this one as current and never prints the raw token
    await page.goto('/settings/sessions');
    expect(await page.content()).not.toContain(token);
  });

  test('a manager cannot open the platform console', async ({ page }) => {
    await signIn(page, DEMO.manager, DEMO.password);
    await page.goto('/admin-console');
    await expect(page).not.toHaveURL(/\/admin/);
  });

  test('a cashier cannot open the staff page', async ({ page }) => {
    await signIn(page, DEMO.cashier, DEMO.password);
    await page.goto('/staff');
    await expect(page).not.toHaveURL(/\/staff/);
  });

  test('signing out ends the session in the database too', async ({ page }) => {
    await signIn(page, DEMO.manager, DEMO.password);
    const token = (await page.context().cookies()).find((c) => c.name === 'loyalty_session')!.value;
    const key = createHash('sha256').update(token).digest('hex');
    await page.request.post('/api/logout', { form: {} });
    const left = await withDb(async (db) => (await db.query('select 1 from sessions where id = $1', [key])).rowCount);
    expect(left).toBe(0);
  });
});

test.describe('each shop sees only its own data', () => {
  test('the demo shop never sees the other shop', async ({ page }) => {
    await signIn(page, DEMO.manager, DEMO.password);

    await page.goto('/menu/items');
    await expect(page.getByText(DEMO.item).first()).toBeVisible();
    await expect(page.getByText(OTHER.item)).toHaveCount(0);

    await page.goto('/customers');
    await expect(page.getByText(DEMO.customer).first()).toBeVisible();
    await expect(page.getByText(OTHER.customer)).toHaveCount(0);
  });

  test('the other shop never sees the demo shop', async ({ page }) => {
    await signIn(page, OTHER.owner, OTHER.password);

    await page.goto('/menu/items');
    await expect(page.getByText(OTHER.item).first()).toBeVisible();
    await expect(page.getByText(DEMO.item)).toHaveCount(0);

    await page.goto('/customers');
    await expect(page.getByText(OTHER.customer).first()).toBeVisible();
    await expect(page.getByText(DEMO.customer)).toHaveCount(0);
  });
});

test.describe('the cached public menu', () => {
  test('an item marked sold out leaves the menu on the next visit, and comes back', async ({ page, request }) => {
    const itemId = await withDb(async (db) =>
      (await db.query<{ id: string }>(
        `select i.id from menu_items i join merchants m on m.id = i.merchant_id
          where m.slug = 'al-waha-demo' and i.name_ar = $1 limit 1`,
        [DEMO.item]
      )).rows[0]!.id
    );
    // the menu page carries each item's id in the data it sends to the browser
    const menuHasItem = async () => (await (await request.get(`/m/${DEMO.menuSlug}`)).text()).includes(itemId);

    // a first visit puts the menu in the cache
    expect(await menuHasItem()).toBe(true);

    await signIn(page, DEMO.manager, DEMO.password);
    const toggle = async (available: boolean) => {
      await page.goto('/menu/items');
      const form = page.locator('form').filter({ has: page.locator(`input[name=id][value="${itemId}"]`) });
      await form.locator('button[role=switch]').click();
      await expect
        .poll(async () =>
          withDb(async (db) => (await db.query('select is_available from menu_items where id = $1', [itemId])).rows[0].is_available)
        )
        .toBe(available ? 1 : 0);
    };

    await toggle(false);
    expect(await menuHasItem()).toBe(false);

    await toggle(true);
    expect(await menuHasItem()).toBe(true);
  });
});

test.describe('row level security', () => {
  // APP_DATABASE_URL: the same database as the restricted role the app uses (menuos_app)
  test.skip(!process.env.APP_DATABASE_URL, 'APP_DATABASE_URL is not set');

  test('with a shop set, the database itself hides and refuses other shops', async () => {
    const pg = (await import('pg')).default;
    const app = new pg.Client({ connectionString: process.env.APP_DATABASE_URL });
    await app.connect();
    try {
      const demoId = await withDb(async (db) => (await db.query<{ id: string }>("select id from merchants where slug = 'al-waha-demo'")).rows[0]!.id);
      const otherId = await withDb(async (db) => (await db.query<{ id: string }>('select id from merchants where slug = $1', [OTHER.slug])).rows[0]!.id);

      await app.query('begin');
      await app.query("select set_config('app.merchant_id', $1, true)", [demoId]);
      const seen = await app.query<{ merchant_id: string }>('select distinct merchant_id from customers');
      expect(seen.rows.map((r) => r.merchant_id)).toEqual([demoId]);
      await expect(
        app.query("insert into customers (id, merchant_id, full_name, phone) values ('rls-e2e', $1, 'x', '0')", [otherId])
      ).rejects.toThrow(/row-level security/);
      await app.query('rollback');

      // with no shop set (guests, daily jobs) nothing is hidden
      const all = await app.query<{ n: number }>('select count(distinct merchant_id)::int as n from customers');
      expect(all.rows[0]!.n).toBeGreaterThanOrEqual(2);
    } finally {
      await app.end();
    }
  });
});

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

test.describe('menu import', () => {
  test('a spreadsheet adds and updates items after a preview, and the guest menu shows them', async ({ page, request }) => {
    const merchantId = await withDb(async (db) =>
      (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id
    );
    const existing = await withDb(async (db) =>
      (await db.query<{ id: string; name_ar: string; price: number; section: string }>(
        `select i.id, i.name_ar, i.price::float as price, s.name_ar as section
           from menu_items i join menu_sections s on s.id = i.section_id
          where i.merchant_id = $1 order by s.sort_order, i.sort_order limit 1`,
        [merchantId]
      )).rows[0]!
    );
    const newSection = 'قسم الاستيراد التجريبي';
    const cleanup = () =>
      withDb(async (db) => {
        await db.query('update menu_items set price = $1 where id = $2', [existing.price, existing.id]);
        await db.query('delete from menu_sections where merchant_id = $1 and name_ar = $2', [merchantId, newSection]);
      });
    await cleanup();

    const csv = [
      'القسم,الصنف,السعر,الوصف,متاح',
      `${newSection},عصير تجريبي,٤٢,عصير طازة,نعم`,
      `,كيكة تجريبية,30 ج.م,,لا`,
      `${existing.section},${existing.name_ar},${existing.price + 1},,`,
      `${newSection},صنف بسعر غلط,abc,,`,
    ].join('\n');

    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu');
      await expect(page.getByTestId('menu-import')).toHaveAttribute('href', '/menu/import');
      await page.goto('/menu/import');

      // the template downloads as an Excel file
      const template = await page.request.get('/menu/import/template');
      expect(template.status()).toBe(200);
      expect(template.headers()['content-type']).toContain('spreadsheetml');

      await page.getByTestId('import-file').setInputFiles({ name: 'menu.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
      await page.getByTestId('import-preview').click();
      const plan = page.getByTestId('import-plan');
      await expect(plan.locator('[data-summary=sections] dd')).toHaveText('1');
      await expect(plan.locator('[data-summary=new] dd')).toHaveText('2');
      await expect(plan.locator('[data-summary=updated] dd')).toHaveText('1');
      await expect(plan.locator('[data-summary=problems] dd')).toHaveText('1');
      await expect(page.getByTestId('import-problems')).toContainText('abc');
      await expect(page.getByTestId('import-updated')).toContainText(existing.name_ar);

      // nothing is saved before the confirmation
      const before = await withDb(async (db) =>
        (await db.query('select count(*)::int as n from menu_sections where merchant_id = $1 and name_ar = $2', [merchantId, newSection])).rows[0].n
      );
      expect(before).toBe(0);

      await page.getByTestId('import-confirm').click();
      await expect(page.getByTestId('import-done')).toBeVisible();

      const saved = await withDb(async (db) => ({
        items: (await db.query(
          `select i.name_ar, i.price::float as price, i.is_available from menu_items i join menu_sections s on s.id = i.section_id
            where s.merchant_id = $1 and s.name_ar = $2 order by i.sort_order`,
          [merchantId, newSection]
        )).rows,
        price: (await db.query('select price::float as price from menu_items where id = $1', [existing.id])).rows[0].price,
      }));
      expect(saved.items).toEqual([
        { name_ar: 'عصير تجريبي', price: 42, is_available: 1 },
        { name_ar: 'كيكة تجريبية', price: 30, is_available: 0 },
      ]);
      expect(saved.price).toBeCloseTo(existing.price + 1, 2);

      // the guest menu shows the new section right away
      const menu = await request.get(`/m/${DEMO.menuSlug}`);
      expect(await menu.text()).toContain('عصير تجريبي');
    } finally {
      await cleanup();
    }
  });
});

test.describe('online payment at signup', () => {
  test('Paymob keys from the Payment tab turn card payment on, and a no-trial signup is sent to pay', async ({ page, browser }) => {
    const PAYMOB_KEYS = ['paymob_api_key', 'paymob_public_key', 'paymob_hmac_secret', 'paymob_integration_id', 'paymob_wallet_integration_id'];
    const saved = await withDb(async (db) =>
      (await db.query<{ key: string; label: string | null; value: string | null; is_secret: number }>(
        'select key, label, value, is_secret from platform_settings where key = any($1)',
        [PAYMOB_KEYS]
      )).rows
    );
    const plan = await withDb(async (db) => (await db.query<{ trial_days: number | null }>(`select trial_days from plans where id = 'menu'`)).rows[0]!);
    const email = `e2e-pay-${Date.now()}@example.test`;

    try {
      // 1. the platform admin fills in Paymob on the Payment tab
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/admin-console/settings?tab=payment');
      const card = page.getByTestId('paymob-card');
      await expect(card.getByTestId('paymob-status')).toBeVisible();
      await expect(card).toContainText('/api/paymob/webhook');

      // a public key typed into the secret box is refused
      await card.locator('input[name=paymob_secret_key]').fill('egy_pk_test_swapped');
      await Promise.all([page.waitForURL(/paymob=bad_secret/), card.getByTestId('paymob-save').click()]);
      await expect(page.getByTestId('paymob-card').getByRole('alert')).toContainText('egy_sk_');

      await page.goto('/admin-console/settings?tab=payment');
      const form = page.getByTestId('paymob-card');
      await form.locator('input[name=paymob_secret_key]').fill('egy_sk_test_e2e_not_real');
      await form.locator('input[name=paymob_public_key]').fill('egy_pk_test_e2e_not_real');
      await form.locator('input[name=paymob_hmac_secret]').fill('E2E0HMAC0NOT0REAL');
      await form.locator('input[name=paymob_integration_id]').fill('6100106');
      await Promise.all([page.waitForURL(/paymob=saved/), form.getByTestId('paymob-save').click()]);
      await expect(page.getByTestId('paymob-status')).toHaveAttribute('data-live', '1');
      // the secret is stored encrypted, never as typed
      const stored = await withDb(async (db) =>
        (await db.query<{ value: string }>(`select value from platform_settings where key = 'paymob_api_key'`)).rows[0]!.value
      );
      expect(stored.startsWith('enc:v1:')).toBe(true);

      // 2. a new owner signs up on a plan with no trial
      await withDb((db) => db.query(`update plans set trial_days = 0 where id = 'menu'`));
      const owner = await browser.newPage();
      await owner.goto('/signup');
      await owner.locator('input[name=full_name]').fill('مالك تجربة الدفع');
      await owner.locator('input[name=email]').fill(email);
      await owner.locator('input[name=password]').fill('Pay#Test2026x');
      await Promise.all([owner.waitForURL(/\/onboarding/), owner.getByRole('button', { name: /حساب|تسجيل|سجّل/ }).last().click()]);
      await owner.locator('input[name=name]').fill('مطعم تجربة الدفع');
      await owner.locator('input[name=slug]').fill(`e2e-pay-${Date.now().toString(36)}`);
      await owner.locator('input[name=phone]').fill('01001234567');
      await owner.locator('input[name=plan_id][value=menu]').check();
      await expect(owner.getByTestId('signup-plan-note')).toContainText('صفحة الدفع');
      // the fake keys make Paymob refuse the payment, so the owner lands on billing with the error,
      // still waiting, and with the pay button there
      await owner.getByRole('button', { name: 'سجّل وادفع' }).click();
      await owner.waitForURL(/\/billing\?msg=/, { timeout: 30_000 });
      await expect(owner.getByTestId('pending-note')).toContainText('ادفع أونلاين');
      await expect(owner.getByTestId('banner-pay')).toBeVisible();
      await expect(owner.getByTestId('pay-now')).toBeVisible();
      const state = await withDb(async (db) =>
        (await db.query<{ status: string; payments: number }>(
          `select s.status, (select count(*)::int from payments p where p.merchant_id = s.merchant_id) as payments
             from subscriptions s join staff st on st.merchant_id = s.merchant_id join users u on u.id = st.user_id where u.email = $1`,
          [email]
        )).rows[0]!
      );
      expect(state.status).toBe('pending');
      expect(state.payments).toBe(1);
      await owner.close();
    } finally {
      await withDb(async (db) => {
        await db.query('update plans set trial_days = $1 where id = $2', [plan.trial_days, 'menu']);
        await db.query('delete from platform_settings where key = any($1)', [PAYMOB_KEYS]);
        for (const row of saved) {
          await db.query(`insert into platform_settings (key, label, value, is_secret, updated_at) values ($1, $2, $3, $4, now()::text)`, [
            row.key,
            row.label,
            row.value,
            row.is_secret,
          ]);
        }
        await db.query(
          `delete from merchants where id in (select st.merchant_id from staff st join users u on u.id = st.user_id where u.email = $1)`,
          [email]
        );
        await db.query('delete from users where email = $1', [email]);
      });
    }
  });
});

test.describe('shop scope', () => {
  test('the shop scope is applied to a signed-in request', async ({ page }) => {
    await signIn(page, DEMO.manager, DEMO.password);
    const response = await page.request.get('/api/health/scope');
    test.skip(response.status() === 404, 'E2E_SCOPE_PROBE is not set for this server');
    const body = await response.json();
    expect(body.scoped, JSON.stringify(body)).toBe(true);
  });
});

test.describe('plans and payment messages', () => {
  test('the plan picked on the pricing page is the one already chosen at onboarding', async ({ page }) => {
    const email = `e2e-plan-${Date.now().toString(36)}@example.com`;
    try {
      await page.goto('/');
      await Promise.all([page.waitForURL(/\/signup\?plan=orders/), page.getByTestId('pricing-cta-orders').click()]);
      await page.locator('input[name=full_name]').fill('مالك باقة الطلبات');
      await page.locator('input[name=email]').fill(email);
      await page.locator('input[name=password]').fill('Plan#Test2026x');
      await Promise.all([page.waitForURL(/\/onboarding\?plan=orders/), page.getByRole('button', { name: /حساب|تسجيل|سجّل/ }).last().click()]);
      // only the chosen plan shows, already ticked; the owner can still open the others
      await expect(page.locator('input[name=plan_id][value=orders]')).toBeChecked();
      await expect(page.locator('input[name=plan_id][value=menu]')).toHaveCount(0);
      await page.getByTestId('change-plan').click();
      await expect(page.locator('input[name=plan_id][value=menu]')).toBeVisible();
      await expect(page.locator('input[name=plan_id][value=orders]')).toBeChecked();
    } finally {
      await withDb((db) => db.query('delete from users where email = $1', [email]));
    }
  });

  test('a card declined on Paymob comes back with a plain reason', async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto('/billing?success=false&data.message=Insufficient%20funds&txn_response_code=51');
    const banner = page.getByTestId('billing-banner');
    await expect(banner).toContainText('الدفع ما تمش');
    await expect(banner).toContainText('رصيد الكارت مش كفاية');
    await page.goto('/billing?success=false&data.message=Do%20not%20honor');
    await expect(page.getByTestId('billing-banner')).toContainText('البنك رفض العملية');
  });
});

test.describe('platform payments and shop clean-up', () => {
  test('the payments statement lists every outcome, and ticked shops are deleted together', async ({ page }) => {
    const tag = Date.now().toString(36);
    const shops = [newId(), newId()];
    const now = new Date().toISOString();
    await withDb(async (db) => {
      for (const [i, id] of shops.entries()) {
        await db.query(
          `insert into merchants (id, name, slug, country, currency, email, onboarding_completed, created_at, updated_at)
           values ($1, $2, $3, 'EG', 'EGP', $4, 1, $5, $5)`,
          [id, `محل مسح ${tag} ${i}`, `e2e-bulk-${tag}-${i}`, `bulk-${tag}-${i}@example.test`, now]
        );
      }
      await db.query(
        `insert into payments (id, merchant_id, plan_id, amount_cents, currency, kind, provider, status, special_reference, error, created_at, updated_at)
         values ($1, $2, 'orders', 24900, 'EGP', 'checkout', 'paymob', 'failed', $3, 'Insufficient funds', $4, $4)`,
        [newId(), shops[0], `e2e-fail-${tag}`, now]
      );
      await db.query(
        `insert into payments (id, merchant_id, plan_id, amount_cents, currency, kind, provider, status, special_reference, paid_at, created_at, updated_at)
         values ($1, $2, 'loyalty', 10000, 'EGP', 'upgrade', 'paymob', 'paid', $3, $4, $4, $4)`,
        [newId(), shops[1], `e2e-paid-${tag}`, now]
      );
    });

    await signIn(page, DEMO.owner, DEMO.password);
    // the statement: the failed one with its reason, the paid upgrade, and filters
    await page.goto(`/admin-console/payments?q=${encodeURIComponent(`مسح ${tag}`)}`);
    await expect(page.locator('[data-ledger=failed]')).toContainText('Insufficient funds');
    await expect(page.locator('[data-ledger=paid][data-kind=upgrade]')).toBeVisible();
    await expect(page.getByTestId('ledger-totals')).toContainText('100');
    await page.goto(`/admin-console/payments?status=failed&q=${encodeURIComponent(`مسح ${tag}`)}`);
    await expect(page.locator('[data-ledger]')).toHaveCount(1);
    const csv = await page.request.get(`/admin-console/payments/csv?q=${encodeURIComponent(`مسح ${tag}`)}`);
    expect(csv.headers()['content-type']).toContain('text/csv');
    const body = await csv.text();
    expect(body).toContain(`e2e-fail-${tag}`);
    expect(body).toContain(`e2e-paid-${tag}`);

    // bulk delete: a wrong count deletes nothing, the right one deletes both
    await page.goto(`/admin-console/merchants?q=${encodeURIComponent(`مسح ${tag}`)}`);
    await expect(page.getByTestId('bulk-pick')).toHaveCount(2);
    await page.getByTestId('bulk-all').check();
    await expect(page.getByTestId('bulk-count')).toContainText('2');
    await page.getByTestId('bulk-open').click();
    await page.getByTestId('bulk-reason').fill('محلات تجربة');
    await page.getByTestId('bulk-confirm').fill('3');
    await Promise.all([page.waitForURL(/bulk=confirm_count/), page.getByTestId('bulk-submit').click()]);
    await expect(page.getByTestId('bulk-error')).toBeVisible();
    expect(await withDb(async (db) => (await db.query('select id from merchants where id = any($1)', [shops])).rowCount)).toBe(2);

    await page.goto(`/admin-console/merchants?q=${encodeURIComponent(`مسح ${tag}`)}`);
    await page.getByTestId('bulk-all').check();
    await page.getByTestId('bulk-open').click();
    await page.getByTestId('bulk-reason').fill('محلات تجربة');
    await page.getByTestId('bulk-confirm').fill('٢');
    await Promise.all([page.waitForURL(/deleted=2/), page.getByTestId('bulk-submit').click()]);
    await expect(page.getByTestId('deleted-note')).toContainText('2');
    expect(await withDb(async (db) => (await db.query('select id from merchants where id = any($1)', [shops])).rowCount)).toBe(0);
    const logged = await withDb(async (db) => (await db.query(`select id from admin_audit where action = 'delete' and merchant_id = any($1)`, [shops])).rowCount);
    expect(logged).toBe(2);

    // the paid upgrade stays in the statement under the shop's name; the failed one went with the shop
    await page.goto(`/admin-console/payments?q=${encodeURIComponent(`مسح ${tag}`)}`);
    await expect(page.locator('[data-ledger]')).toHaveCount(1);
    await expect(page.locator('[data-ledger=paid]')).toContainText(`محل مسح ${tag} 1`);
    await expect(page.getByTestId('ledger-deleted-shop')).toBeVisible();
    await withDb((db) => db.query('delete from payments where special_reference = $1', [`e2e-paid-${tag}`]));
  });
});

test.describe('dashboard layout', () => {
  test('each settings page saves only its own part, and the old addresses lead to the new pages', async ({ page }) => {
    const before = await withDb(async (db) =>
      (await db.query<{ app_settings: string | null }>('select app_settings from merchants where id = (select merchant_id from staff where email = $1 limit 1)', [DEMO.owner])).rows[0]!
    );
    try {
      await signIn(page, DEMO.owner, DEMO.password);

      // ordering: VAT 14, service 12
      await page.goto('/orders/settings');
      await page.locator('input[name=taxRate]').fill('14');
      await page.locator('input[name=serviceRate]').fill('12');
      await Promise.all([page.waitForURL(/\/orders\/settings\?saved=1/), page.locator('[data-testid=orders-settings] button[type=submit]').click()]);

      // the menu details are saved from their own page and leave ordering alone
      await page.goto('/menu/details');
      await page.locator('input[name=welcome]').fill('أهلاً بيك في الواحة');
      await Promise.all([page.waitForURL(/\/menu\/details\?saved=1/), page.getByTestId('menu-details-form').locator('button[type=submit]').click()]);
      await expect(page.locator('input[name=welcome]')).toHaveValue('أهلاً بيك في الواحة');
      await page.goto('/orders/settings');
      await expect(page.locator('input[name=taxRate]')).toHaveValue('14');
      await expect(page.locator('input[name=serviceRate]')).toHaveValue('12');

      // and ordering leaves the menu details alone
      await page.locator('input[name=serviceRate]').fill('10');
      await Promise.all([page.waitForURL(/\/orders\/settings\?saved=1/), page.locator('[data-testid=orders-settings] button[type=submit]').click()]);
      await page.goto('/menu/details');
      await expect(page.locator('input[name=welcome]')).toHaveValue('أهلاً بيك في الواحة');

      // the menu colour lives with the menu look
      await page.goto('/menu/design');
      await expect(page.getByTestId('menu-color-form')).toBeVisible();
      await expect(page.getByTestId('menu-tabs')).toContainText('شكل المنيو');

      // settings: details, dashboard colours and the plan as three tabs, no link cards
      await page.goto('/settings');
      const settingsTabs = page.getByTestId('settings-tabs');
      await expect(settingsTabs).toContainText('ألوان لوحة التحكم');
      await expect(page.getByTestId('dashboard-theme')).toHaveCount(0);
      await settingsTabs.getByText('ألوان لوحة التحكم').click();
      await expect(page.getByTestId('dashboard-theme')).toBeVisible();
      await page.getByTestId('settings-tabs').getByText('الاشتراك والباقات').click();
      await expect(page).toHaveURL(/\/billing/);
      await expect(page.getByTestId('settings-tabs')).toBeVisible();

      // old addresses
      await page.goto('/settings/menu');
      await expect(page).toHaveURL(/\/menu\/design/);
      await page.goto('/settings/cashier');
      await expect(page).toHaveURL(/\/orders\/settings/);
    } finally {
      await withDb((db) =>
        db.query('update merchants set app_settings = $1 where id = (select merchant_id from staff where email = $2 limit 1)', [before.app_settings, DEMO.owner])
      );
    }
  });

  test('a manager sees the menu and its links but not the owner-only look and details', async ({ page }) => {
    await signIn(page, DEMO.manager, DEMO.password);
    await page.goto('/menu');
    const tabs = page.getByTestId('menu-tabs');
    await expect(tabs).toContainText('الأصناف');
    await expect(tabs).toContainText('الروابط');
    await expect(tabs).not.toContainText('شكل المنيو');
    await page.goto('/menu/design');
    await expect(page).not.toHaveURL(/\/menu\/design/);
  });
});

test.describe('add-ons library', () => {
  test('a group made once shows on a whole section, keeps its limit, and a run-out add-on disappears', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const section = await withDb(async (db) =>
      (await db.query<{ id: string; name_ar: string }>(
        'select s.id, s.name_ar from menu_sections s join menu_items i on i.section_id = s.id where i.merchant_id = $1 and i.name_ar = $2 limit 1',
        [merchantId, DEMO.item]
      )).rows[0]!
    );
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const groupName = `إضافات اختبار ${Date.now().toString(36)}`;

    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fillGroup(fresh, groupName, [['طحينة', '5'], ['سلطة', '10'], ['بطاطس', '١٥']]);
      await fresh.getByRole('button', { name: 'أكتر من حاجة' }).click();
      await fresh.locator('input[name=max]').fill('2');
      await expect(fresh.getByTestId('addon-rule-sentence')).toContainText('لحد 2');
      await Promise.all([page.waitForURL(/\/menu\/addons\?saved=1/), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      const group = page.getByTestId('addon-group').filter({ hasText: groupName });
      await expect(group.getByTestId('addon-option')).toHaveCount(3);
      await expect(group).toContainText('لحد 2');

      // link it to the whole section
      // a group linked to nothing opens its "where it shows" panel by itself
      await expect(group.getByTestId('addon-links')).toBeVisible();
      await group.getByTestId('addon-links').locator(`input[name=section_ids][value="${section.id}"]`).check();
      await Promise.all([page.waitForURL(/\/menu\/addons\?saved=1/), group.getByTestId('addon-links').getByRole('button', { name: 'احفظ' }).click()]);
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-where')).toContainText(section.name_ar);

      // the guest sees it on the item, cannot pick a third, and the order carries the two picked
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await guest.locator('article').getByText(DEMO.item).first().click();
      const sheetGroup = guest.getByTestId('sheet-group').filter({ hasText: groupName });
      await expect(sheetGroup).toContainText('اختار لحد 2');
      await sheetGroup.getByTestId('sheet-option').filter({ hasText: 'طحينة' }).click();
      await sheetGroup.getByTestId('sheet-option').filter({ hasText: 'بطاطس' }).click();
      await sheetGroup.getByTestId('sheet-option').filter({ hasText: 'سلطة' }).click();
      await expect(sheetGroup.getByTestId('sheet-option').filter({ hasText: 'سلطة' })).toHaveAttribute('aria-checked', 'false');
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الإضافات');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      const picked = await withDb(async (db) =>
        (await db.query<{ option_name: string; price_delta: number }>(
          `select option_name, price_delta::float as price_delta from order_item_options
            where order_id = (select id from orders where merchant_id = $1 order by created_at desc limit 1) and group_name = $2 order by option_name`,
          [merchantId, groupName]
        )).rows
      );
      expect(picked).toEqual([
        { option_name: 'بطاطس', price_delta: 15 },
        { option_name: 'طحينة', price_delta: 5 },
      ]);

      // salad runs out: it leaves the guest menu
      await page.goto('/menu/addons');
      const card = page.getByTestId('addon-group').filter({ hasText: groupName });
      await card.getByTestId('addon-edit').locator('summary').click();
      const salad = card.getByTestId('editor-row').filter({ has: page.locator('input[value="سلطة"]') });
      await salad.getByTestId('editor-available').click();
      await Promise.all([page.waitForURL(/\/menu\/addons\?saved=1/), card.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-option').filter({ hasText: 'سلطة' })).toHaveAttribute('data-available', '0');
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await guest.locator('article').getByText(DEMO.item).first().click();
      const again = guest.getByTestId('sheet-group').filter({ hasText: groupName });
      await expect(again.getByTestId('sheet-option')).toHaveCount(2);
      await expect(again).not.toContainText('سلطة');
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchantId, groupName]);
        // the test's order is closed, so the table takes new orders next time
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('offers and discounts', () => {
  test('a percentage off a section shows on the menu, is charged on the order and shows on the receipt', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const item = await withDb(async (db) =>
      (await db.query<{ id: string; price: number; section_id: string; section: string }>(
        `select i.id, i.price::float as price, i.section_id, s.name_ar as section
           from menu_items i join menu_sections s on s.id = i.section_id where i.merchant_id = $1 and i.name_ar = $2 limit 1`,
        [merchantId, DEMO.item]
      )).rows[0]!
    );
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const offerName = `خصم اختبار ${Date.now().toString(36)}`;

    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers?new=items');
      const form = page.getByTestId('offer-new');
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('select[name=kind]').selectOption('percent');
      await form.locator('input[name=value]').fill('20');
      await form.locator('input[name=scope][value=sections]').check();
      // "sections" with nothing ticked is refused
      await Promise.all([page.waitForURL(/error=targets/), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('offer-error')).toBeVisible();
      const again = page.getByTestId('offer-new');
      await again.locator('input[name=name]').fill(offerName);
      await again.locator('input[name=value]').fill('20');
      await again.locator('input[name=scope][value=sections]').check();
      await again.locator(`input[name=section_ids][value="${item.section_id}"]`).check();
      await Promise.all([page.waitForURL(/saved=1/), again.getByRole('button', { name: 'اعمل العرض' }).click()]);
      const card = page.getByTestId('offer-card').filter({ hasText: offerName });
      await expect(card).toHaveAttribute('data-state', 'live');
      await expect(card).toContainText('-20%');

      // the guest sees the offers strip and the struck price
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      const strip = guest.getByTestId('offers-strip');
      await expect(strip).toContainText(offerName);
      // a tap on the card shows only the offer's items, the item among them
      await strip.getByTestId('offer-card').filter({ hasText: offerName }).getByRole('button').click();
      await expect(guest.getByTestId('clear-offer-filter')).toBeVisible();
      await expect(guest.locator('article').getByText(DEMO.item).first()).toBeVisible();
      const expected = Math.round(item.price * 0.8 * 100) / 100;
      await guest.locator('article').getByText(DEMO.item).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف العرض');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await expect(guest.getByTestId('track-discount').first()).toContainText(offerName);

      const line = await withDb(async (db) =>
        (await db.query<{ id: string; order_id: string; unit_price: number; original_price: number; discount: number; offer_name: string; extras: number }>(
          `select i.id, i.order_id, i.unit_price::float as unit_price, i.original_price::float as original_price, i.discount::float as discount, i.offer_name,
                  coalesce((select sum(price_delta) from order_item_options where order_item_id = i.id), 0)::float as extras
             from order_items i join orders o on o.id = i.order_id
            where o.merchant_id = $1 and i.item_id = $2 order by o.created_at desc, i.seq desc limit 1`,
          [merchantId, item.id]
        )).rows[0]!
      );
      expect(line.offer_name).toBe(offerName);
      expect(line.discount).toBeCloseTo(Math.round(item.price * 0.2 * 100) / 100, 2);
      // the offer takes off the item's price only; add-ons keep their price
      expect(line.unit_price).toBeCloseTo(expected + line.extras, 2);
      expect(line.original_price).toBeCloseTo(item.price + line.extras, 2);

      // the cashier and the receipt show it
      await page.goto('/orders');
      await expect(page.getByTestId('order-discount').first()).toContainText(offerName);
      await page.goto(`/receipt/${line.order_id}`);
      await expect(page.getByTestId('receipt-discount')).toContainText(offerName);

      // stopped: the menu goes back to the normal price
      await page.goto('/menu/offers');
      await Promise.all([page.waitForURL(/saved=1/), page.getByTestId('offer-card').filter({ hasText: offerName }).getByTestId('offer-toggle').click()]);
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('offer-card').filter({ hasText: offerName })).toHaveCount(0);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('meals', () => {
  test('a meal of fixed items and a drink choice shows what it saves, and the kitchen sees what is in it', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const ids = await withDb(async (db) =>
      Object.fromEntries(
        (await db.query<{ id: string; name_ar: string }>(
          `select id, name_ar from menu_items where merchant_id = $1 and name_ar in ('كلوب ساندوتش', 'بطاطس بالجبنة', 'ليمون بالنعناع', 'موهيتو')`,
          [merchantId]
        )).rows.map((row) => [row.name_ar, row.id])
      )
    );
    const sectionId = await withDb(async (db) => (await db.query<{ section_id: string }>('select section_id from menu_items where id = $1', [ids['كلوب ساندوتش']])).rows[0]!.section_id);
    const savedSettings = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(savedSettings || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const mealName = `وجبة اختبار ${Date.now().toString(36)}`;

    // every save reloads the page on a new address; wait for that one, not one already showing
    const saved = async (click: Promise<void>) => {
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), click]);
    };
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/meals');
      const form = page.getByTestId('meal-new');
      if ((await form.getAttribute('open')) === null) await form.locator('summary').click();
      await form.locator('input[name=name]').fill(mealName);
      await form.locator('input[name=price]').fill('60');
      await form.locator('select[name=section_id]').selectOption(sectionId);
      await form.locator(`input[name=item_ids][value="${ids['كلوب ساندوتش']}"]`).check();
      await form.locator(`input[name=item_ids][value="${ids['بطاطس بالجبنة']}"]`).check();
      await saved(form.getByRole('button', { name: 'اعمل الوجبة' }).click());
      const card = page.getByTestId('meal-card').filter({ hasText: mealName });
      await expect(card.getByTestId('meal-fixed')).toHaveCount(2);

      // a required drink choice: lemon mint at no extra, mojito +5
      await card.locator('input[name=name][placeholder*="اختار مشروب"]').fill('اختار مشروب');
      await saved(card.getByRole('button', { name: 'ضيف اختيار' }).click());
      const choice = () => page.getByTestId('meal-card').filter({ hasText: mealName }).getByTestId('meal-choice');
      await choice().locator('select[name=item_id]').selectOption(ids['ليمون بالنعناع']);
      await saved(choice().getByRole('button', { name: 'ضيف' }).click());
      await choice().locator('select[name=item_id]').selectOption(ids['موهيتو']);
      await choice().locator('input[name=price]').fill('5');
      await saved(choice().getByRole('button', { name: 'ضيف' }).click());
      await expect(choice().getByTestId('meal-choice-option')).toHaveCount(2);
      await expect(choice().getByTestId('meal-choice-option').nth(1)).toContainText('موهيتو');
      // 32 + 22 + the cheapest drink (14) = 68 against 60
      await expect(page.getByTestId('meal-card').filter({ hasText: mealName })).toContainText('8');

      // the guest: the meals row, the contents and the saving, then a mojito meal
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('meals-row')).toContainText(mealName);
      await expect(guest.getByTestId('meals-row')).toContainText('كلوب ساندوتش');
      await guest.getByTestId('meals-row').getByText(mealName).click();
      const drinks = guest.getByTestId('sheet-group').filter({ hasText: 'اختار مشروب' });
      await drinks.getByTestId('sheet-option').filter({ hasText: 'موهيتو' }).click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الوجبة');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await guest.close();

      const line = await withDb(async (db) =>
        (await db.query<{ unit_price: number; components: string; discount: number }>(
          `select i.unit_price::float as unit_price, i.components, i.discount::float as discount from order_items i join orders o on o.id = i.order_id
            where o.merchant_id = $1 and i.name_ar = $2 order by o.created_at desc limit 1`,
          [merchantId, mealName]
        )).rows[0]!
      );
      expect(line.unit_price).toBe(65);
      expect(line.discount).toBe(0);
      expect(line.components).toBe('كلوب ساندوتش ×1 · بطاطس بالجبنة ×1');
      await page.goto('/orders');
      await expect(page.getByTestId('order-components').first()).toContainText('كلوب ساندوتش');
    } finally {
      await withDb(async (db) => {
        await db.query(`delete from menu_items where merchant_id = $1 and name_ar = $2`, [merchantId, mealName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [savedSettings, merchantId]);
      });
    }
  });
});

test.describe('easier menu building', () => {
  test('add-ons are ticked on the item itself, and a new meal shows its price separately and the saving', async ({ page }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const groupName = `صوصات ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fillGroup(fresh, groupName, [['كاتشب'], ['مايونيز', '3']]);
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      // a group that shows nowhere yet says so, with its link panel open
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-links')).toBeVisible();

      // tick it on the item's own screen
      await page.goto('/menu/items');
      await page.getByText('كلوب ساندوتش').first().click();
      // picked from a closed list, then shown as a chip
      const addons = page.getByTestId('item-addons');
      await addons.getByTestId('add-addon-group').selectOption({ label: groupName });
      await expect(addons.getByTestId('item-addon-chip').filter({ hasText: groupName })).toBeVisible();
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const linked = await withDb(async (db) =>
        (await db.query(
          `select 1 from addon_links l join addon_groups g on g.id = l.group_id join menu_items i on i.id = l.item_id
            where g.merchant_id = $1 and g.name_ar = $2 and i.name_ar = 'كلوب ساندوتش'`,
          [merchantId, groupName]
        )).rowCount
      );
      expect(linked).toBe(1);
      await page.goto('/menu/addons');
      await expect(page.getByTestId('addon-group').filter({ hasText: groupName }).getByTestId('addon-where')).toContainText('كلوب ساندوتش');

      // the meal calculator: 32 + 22 = 54, a price of 45 saves 9 (17%)
      await page.goto('/menu/meals');
      const form = page.getByTestId('meal-new');
      if ((await form.getAttribute('open')) === null) await form.locator('summary').click();
      await form.getByLabel('كلوب ساندوتش').check();
      await form.getByLabel('بطاطس بالجبنة').check();
      await expect(form.getByTestId('meal-math')).toContainText('54');
      await form.locator('input[name=price]').fill('45');
      await expect(form.getByTestId('meal-saving')).toContainText('9');
      await expect(form.getByTestId('meal-saving')).toContainText('17%');
      await form.locator('input[name=price]').fill('60');
      await expect(form.getByTestId('meal-saving')).toContainText('أغلى');
    } finally {
      await withDb((db) => db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchantId, groupName]));
    }
  });
});

test.describe('order offers', () => {
  test('free delivery over an amount and a discount: the cart nudges, the order is charged and the receipt says so', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, deliveryEnabled: true, deliveryFee: 15, deliveryMin: 0, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    // many orders in one test run would hit the guest-order limit (6 a minute from one address)
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const tag = Date.now().toString(36);
    const freeName = `توصيل ${tag}`;
    const discountName = `خصم طلب ${tag}`;

    try {
      await signIn(page, DEMO.owner, DEMO.password);
      // free delivery over 50
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-free_delivery').click();
      const free = page.getByTestId('order-offer-form-free_delivery');
      await free.locator('input[name=name]').fill(freeName);
      await free.locator('input[name=min_subtotal]').fill('50');
      let before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), free.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('order-offer-card').filter({ hasText: freeName })).toHaveAttribute('data-state', 'live');
      // 10% off table orders over 30 (not delivery)
      await page.goto('/menu/offers?new=order_discount');
      const discount = page.getByTestId('order-offer-form-order_discount');
      await discount.locator('input[name=name]').fill(discountName);
      await discount.locator('input[name=min_subtotal]').fill('30');
      await discount.locator('input[name=value]').fill('10');
      await discount.locator('input[name=modes][value=delivery]').uncheck();
      before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), discount.getByRole('button', { name: 'اعمل العرض' }).click()]);

      // the guest at a table: a latte alone is below 30, so the cart says how much is left
      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('offers-strip')).toContainText('للطلب فوق');
      const add = async (name: string) => {
        await guest.locator('article').getByText(name, { exact: true }).first().click();
        await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      };
      await add('لاتيه');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-next]:visible')).toContainText('خصم 10%');
      await guest.keyboard.press('Escape');
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      // the club sandwich takes it over 30: the discount is applied in the cart
      await add('كلوب ساندوتش');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-applied]:visible')).toContainText(discountName);
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await expect(guest.getByTestId('cart-order-discount')).toBeVisible();
      // as a delivery order the same cart (over 50) gets free delivery instead
      await guest.getByRole('button', { name: 'دليفري' }).click();
      await expect(guest.getByTestId('cart-delivery')).toContainText('مجانًا');
      // and the table discount is not for delivery orders
      await expect(guest.getByTestId('cart-order-discount')).toHaveCount(0);
      await guest.getByRole('button', { name: 'على الترابيزة' }).click();
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف العرض');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await expect(guest.getByTestId('track-order-discount')).toContainText(discountName);

      const order = await withDb(async (db) =>
        (await db.query<{ id: string; total: number; order_discount: number; order_offer_name: string; items: number }>(
          `select o.id, o.total::float as total, o.order_discount::float as order_discount, o.order_offer_name,
                  (select coalesce(sum(unit_price * qty), 0) from order_items where order_id = o.id)::float as items
             from orders o where o.merchant_id = $1 order by o.created_at desc limit 1`,
          [merchantId]
        )).rows[0]!
      );
      expect(order.order_offer_name).toBe(discountName);
      expect(order.order_discount).toBeCloseTo(Math.round(order.items * 10) / 100, 2);
      expect(order.total).toBeCloseTo(order.items - order.order_discount, 2);
      await page.goto(`/receipt/${order.id}`);
      await expect(page.getByTestId('receipt-order-discount')).toContainText(discountName);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar in ($2, $3)', [merchantId, freeName, discountName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('quantity offers', () => {
  test('buy 2 hot drinks and the cheapest third is free: tag, nudge, applied and charged', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const hot = await withDb(async (db) => (await db.query<{ id: string }>(`select id from menu_sections where merchant_id = $1 and name_ar = 'مشروبات ساخنة'`, [merchantId])).rows[0]!.id);
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const settings = JSON.parse(saved || '{}');
    settings.menu = { ...(settings.menu ?? {}), ordersEnabled: true, taxRate: 0, serviceRate: 0 };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(settings), merchantId]));
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    const offerName = `٢ والتالت ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-buy_x_get_y').click();
      const form = page.getByTestId('order-offer-form-buy_x_get_y');
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('input[name=match][value=any]').check();
      await form.locator(`input[name=section_ids][value="${hot}"]`).check();
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('order-offer-card').filter({ hasText: offerName })).toContainText('مشروبات ساخنة');

      const guest = await browser.newPage();
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await expect(guest.getByTestId('quantity-tag').first()).toContainText('اشتري 2 وخد 1');
      const add = async (name: string) => {
        await guest.locator('article').getByText(name, { exact: true }).first().click();
        await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      };
      await add('قهوة تركي');
      await add('كابتشينو');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-units]:visible')).toContainText('ضيف 1 كمان');
      await guest.keyboard.press('Escape');
      await guest.goto(await tablePath(DEMO.menuSlug, '7'));
      await add('شاي بالنعناع');
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.locator('[data-testid=order-offer-applied]:visible')).toContainText(offerName);
      // the cart step already shows the discount and what is left to pay
      await expect(guest.locator('[data-testid=cart-step-discount]:visible')).toContainText('9');
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      // the cheapest of the three (mint tea, 9) is free
      await expect(guest.getByTestId('cart-order-discount')).toContainText('9');
      const name = guest.locator('input[name=customer_name]');
      if (await name.isVisible().catch(() => false)) await name.fill('ضيف الكمية');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await guest.close();
      const order = await withDb(async (db) =>
        (await db.query<{ total: number; order_discount: number; order_offer_name: string }>(
          `select total::float as total, order_discount::float as order_discount, order_offer_name from orders where merchant_id = $1 order by created_at desc limit 1`,
          [merchantId]
        )).rows[0]!
      );
      expect(order.order_offer_name).toBe(offerName);
      expect(order.order_discount).toBe(9);
      expect(order.total).toBe(12 + 17);
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('offers on the table bill', () => {
  test('two orders at a table reach the discount together, and paying splits it over them', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const saved = await withDb(async (db) => (await db.query<{ app_settings: string }>('select app_settings from merchants where id = $1', [merchantId])).rows[0]!.app_settings);
    const offerName = `خصم الفاتورة ${Date.now().toString(36)}`;
    await withDb(async (db) => {
      await db.query(`delete from rate_limits where key like 'order:%'`);
      await db.query(`update orders set status = 'served', paid_at = coalesce(paid_at, now()::text) where merchant_id = $1 and table_label = '7' and paid_at is null`, [merchantId]);
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      // the shop counts offers on the table bill
      await page.goto('/orders/settings');
      await page.getByTestId('offers-on').locator('input[value=bill]').check();
      await page.locator('input[name=taxRate]').fill('0');
      await page.locator('input[name=serviceRate]').fill('0');
      await Promise.all([page.waitForURL(/\/orders\/settings\?saved=1/), page.locator('[data-testid=orders-settings] button[type=submit]').click()]);
      await page.goto('/menu/offers?new=order_discount');
      const form = page.getByTestId('order-offer-form-order_discount');
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('input[name=min_subtotal]').fill('40');
      await form.locator('input[name=value]').fill('10');
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);

      const order = async (item: string) => {
        const guest = await browser.newPage();
        await guest.goto(await tablePath(DEMO.menuSlug, '7'));
        await guest.getByText(item, { exact: true }).first().click();
        await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
        await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
        // no nudge on a table order: the cart says the offer counts on the bill
        await expect(guest.locator('[data-testid=offers-on-bill-note]:visible')).toBeVisible();
        await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
        const name = guest.locator('input[name=customer_name]');
        if (await name.isVisible().catch(() => false)) await name.fill('ضيف الفاتورة');
        await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
        await guest.close();
        // the kitchen starts it, so the next one is a new order
        await withDb((db) => db.query(`update orders set status = 'preparing' where merchant_id = $1 and table_label = '7' and status = 'new'`, [merchantId]));
      };
      await order('لاتيه');
      await order('كلوب ساندوتش');
      const sent = await withDb(async (db) =>
        (await db.query<{ id: string; total: number; order_discount: number }>(
          `select id, total::float as total, order_discount::float as order_discount from orders where merchant_id = $1 and table_label = '7' and paid_at is null order by created_at`,
          [merchantId]
        )).rows
      );
      expect(sent.length).toBe(2);
      expect(sent.every((row) => row.order_discount === 0)).toBe(true);
      const items = sent.reduce((sum, row) => sum + row.total, 0);

      // the bill: 10% of both orders together
      await page.goto('/orders/tables');
      const bill = page.locator('[data-table="7"]');
      await expect(bill.getByTestId('bill-offer')).toContainText(offerName);
      const discount = Math.round(items * 10) / 100;
      await expect(bill.getByTestId('bill-total')).toContainText(String(Math.round((items - discount) * 100) / 100));
      await bill.getByTestId('pay-cash').click();
      await expect(page.locator('[data-table="7"]')).toHaveCount(0);

      const paid = await withDb(async (db) =>
        (await db.query<{ total: number; order_discount: number; order_offer_name: string | null }>(
          `select total::float as total, order_discount::float as order_discount, order_offer_name from orders where id = any($1)`,
          [sent.map((row) => row.id)]
        )).rows
      );
      expect(Math.round(paid.reduce((sum, row) => sum + row.order_discount, 0) * 100) / 100).toBe(discount);
      expect(Math.round(paid.reduce((sum, row) => sum + row.total, 0) * 100) / 100).toBe(Math.round((items - discount) * 100) / 100);
      expect(paid.every((row) => row.order_offer_name === offerName)).toBe(true);
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '7' and status not in ('served', 'cancelled')`, [merchantId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [saved, merchantId]);
      });
    }
  });
});

test.describe('phone navigation', () => {
  test('the More drawer opens a section with an arrow, then goes to a page in it', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await signIn(page, DEMO.owner, DEMO.password);
    await page.goto('/orders');
    await page.getByRole('button', { name: 'المزيد' }).last().tap();
    const drawer = page.getByRole('dialog');
    // the arrow opens the section's list and the drawer stays
    await drawer.getByRole('button', { name: 'المنيو' }).tap();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'المنيو' })).toHaveAttribute('aria-expanded', 'true');
    // a link inside it goes there and closes the drawer
    const link = drawer.locator('a[href^="/menu"]').first();
    const href = (await link.getAttribute('href'))!;
    await link.tap();
    await page.waitForURL((url) => url.pathname === href);
    await expect(drawer).toHaveCount(0);
    await context.close();
  });
});

test.describe('the bell', () => {
  test('lists a table call and a new order, the call is closed from it, the order opens on the orders page', async ({ browser }) => {
    const { merchantId, branchId } = await withDb(async (db) => {
      const row = (await db.query<{ id: string; branch: string }>(
        `select m.id, (select id from branches where merchant_id = m.id order by created_at limit 1) as branch from merchants m where m.slug = 'al-waha-demo'`
      )).rows[0]!;
      return { merchantId: row.id, branchId: row.branch };
    });
    const callId = newId();
    await withDb(async (db) => {
      await db.query(`update waiter_calls set status = 'done' where merchant_id = $1`, [merchantId]);
      await db.query(
        `insert into waiter_calls (id, merchant_id, branch_id, table_label, status, kind, created_at) values ($1, $2, $3, '9', 'open', 'waiter', $4)`,
        [callId, merchantId, branchId, new Date().toISOString()]
      );
    });
    // a guest order at table 9
    const guest = await browser.newPage();
    await withDb((db) => db.query(`delete from rate_limits where key like 'order:%'`));
    await guest.goto(await tablePath(DEMO.menuSlug, '9'));
    await guest.locator('article').getByText(DEMO.item).first().click();
    await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
    await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
    await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
    const name = guest.locator('input[name=customer_name]');
    if (await name.isVisible().catch(() => false)) await name.fill('ضيف الجرس');
    await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
    await guest.close();

    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/dashboard');
      await page.getByTestId('bell').tap();
      const panel = page.getByTestId('bell-panel');
      await expect(panel.getByTestId('bell-call').filter({ hasText: 'ترابيزة 9' })).toBeVisible();
      const order = panel.getByTestId('bell-order').filter({ hasText: 'ترابيزة 9' }).first();
      await expect(order).toBeVisible();

      // "done" closes the call and the panel drops it
      await panel.getByTestId('bell-call').filter({ hasText: 'ترابيزة 9' }).getByTestId('bell-call-done').tap();
      await expect(panel.getByTestId('bell-call').filter({ hasText: 'ترابيزة 9' })).toHaveCount(0);
      const status = await withDb(async (db) => (await db.query<{ status: string }>('select status from waiter_calls where id = $1', [callId])).rows[0]!.status);
      expect(status).toBe('done');

      // the order opens on the orders page, at its card
      const href = (await order.getAttribute('href'))!;
      await order.tap();
      await page.waitForURL((url) => url.pathname === '/orders');
      await expect(page.locator(href.slice(href.indexOf('#')))).toBeVisible();
    } finally {
      await withDb((db) => db.query(`update orders set status = 'served' where merchant_id = $1 and table_label = '9' and status not in ('served','cancelled')`, [merchantId]));
      await context.close();
    }
  });
});

test.describe('email settings', () => {
  test('a sending service is saved with its own server, port, sender and reply-to, and the password is kept when left empty', async ({ page }) => {
    const KEYS = ['smtp_user', 'smtp_pass', 'smtp_host', 'smtp_port', 'smtp_from', 'smtp_reply_to'];
    const saved = await withDb(async (db) =>
      (await db.query<{ key: string; label: string | null; value: string | null; is_secret: number }>(
        'select key, label, value, is_secret from platform_settings where key = any($1)',
        [KEYS]
      )).rows
    );
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/admin-console/settings?tab=email');
      const form = page.getByTestId('mail-form');
      await form.locator('input[name=smtp_host]').fill('smtp-relay.brevo.com');
      await form.locator('input[name=smtp_port]').fill('587');
      await form.locator('input[name=smtp_user]').fill('12345@smtp-brevo.com');
      await form.locator('input[name=smtp_pass]').fill('xsmtpsib-e2e-only');
      await form.locator('input[name=smtp_from]').fill('noreply@taptikapp.com');
      await form.locator('input[name=smtp_reply_to]').fill('support@example.test');
      await Promise.all([page.waitForURL(/mail=saved/), form.getByRole('button').click()]);
      await expect(page.getByTestId('mail-provider')).toContainText('noreply@taptikapp.com');
      await expect(page.getByTestId('mail-provider')).toContainText('smtp-relay.brevo.com');

      // saved again with the password left empty: the key stays
      await Promise.all([page.waitForURL(/mail=saved/), page.getByTestId('mail-form').getByRole('button').click()]);
      const rows = await withDb(async (db) =>
        (await db.query<{ key: string; value: string }>('select key, value from platform_settings where key = any($1)', [KEYS])).rows
      );
      const value = (key: string) => rows.find((row) => row.key === key)?.value;
      expect(value('smtp_host')).toBe('smtp-relay.brevo.com');
      expect(value('smtp_port')).toBe('587');
      expect(value('smtp_from')).toBe('noreply@taptikapp.com');
      expect(value('smtp_reply_to')).toBe('support@example.test');
      expect(value('smtp_pass')).toBeTruthy();
      expect(value('smtp_pass')).not.toBe('xsmtpsib-e2e-only'); // stored encrypted
    } finally {
      await withDb(async (db) => {
        await db.query('delete from platform_settings where key = any($1)', [KEYS]);
        for (const row of saved) {
          await db.query('insert into platform_settings (key, label, value, is_secret) values ($1, $2, $3, $4)', [row.key, row.label, row.value, row.is_secret]);
        }
      });
    }
  });
});

/*
 * Sign in with Google, against a stand-in for Google's two endpoints: the app is
 * started with GOOGLE_AUTH_URL / GOOGLE_TOKEN_URL pointing here (test runs only,
 * E2E_SCOPE_PROBE=1). /auth answers like Google's consent page with the identity
 * the test chose; /token returns an ID token carrying the nonce the app sent.
 */
test.describe('sign in with Google', () => {
  test.describe.configure({ mode: 'serial' });
  const CLIENT_ID = 'e2e-test.apps.googleusercontent.com';
  type Who = { sub: string; email: string; verified: boolean; name: string };
  let who: Who = { sub: '', email: '', verified: true, name: '' };
  const codes = new Map<string, { nonce: string; who: Who }>();
  let server: import('node:http').Server;

  test.beforeAll(async () => {
    const http = await import('node:http');
    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost:3999');
      if (url.pathname === '/auth') {
        const code = `code-${Math.random().toString(36).slice(2)}`;
        codes.set(code, { nonce: url.searchParams.get('nonce') ?? '', who: { ...who } });
        const back = new URL(url.searchParams.get('redirect_uri') ?? '');
        back.searchParams.set('code', code);
        back.searchParams.set('state', url.searchParams.get('state') ?? '');
        res.writeHead(302, { location: back.toString() }).end();
        return;
      }
      if (url.pathname === '/token') {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          const form = new URLSearchParams(body);
          const grant = codes.get(form.get('code') ?? '');
          if (!grant || form.get('client_id') !== CLIENT_ID || !form.get('code_verifier')) {
            res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"invalid_grant"}');
            return;
          }
          const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
          const claims = {
            iss: 'https://accounts.google.com',
            aud: CLIENT_ID,
            exp: Math.floor(Date.now() / 1000) + 600,
            nonce: grant.nonce,
            sub: grant.who.sub,
            email: grant.who.email,
            email_verified: grant.who.verified,
            name: grant.who.name,
          };
          res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id_token: `${part({ alg: 'none' })}.${part(claims)}.x` }));
        });
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(3999, resolve));
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await withDb(async (db) => {
      await db.query(`delete from platform_settings where key in ('google_client_id', 'google_client_secret')`);
      await db.query(`update users set google_sub = null where email = $1`, [DEMO.manager]);
    });
  });

  test('the admin turns it on, then a new owner signs up, an existing manager signs in, and an unverified address is refused', async ({ browser }) => {
    const stamp = Date.now();
    const admin = await (await browser.newContext()).newPage();
    await signIn(admin, DEMO.owner, DEMO.password);
    await admin.goto('/admin-console/settings?tab=security');
    const card = admin.getByTestId('google-card');
    await expect(card.getByTestId('google-redirect')).toContainText('/api/auth/google/callback');
    await card.locator('input[name=google_client_id]').fill(CLIENT_ID);
    await card.locator('input[name=google_client_secret]').fill('GOCSPX-e2e-only-secret');
    await Promise.all([admin.waitForURL(/google=saved/), card.locator('form').first().locator('button[type=submit]').click()]);
    await expect(admin.getByTestId('google-status')).toHaveClass(/emerald/);
    await admin.context().close();

    // 1. someone new: an account is opened and they go on to set up their shop
    const newcomer = await (await browser.newContext()).newPage();
    const newEmail = `e2e-google-${stamp}@example.test`;
    who = { sub: `g-new-${stamp}`, email: newEmail, verified: true, name: 'ضيف جوجل' };
    await newcomer.goto('/signup?plan=menu');
    await newcomer.getByTestId('google-sign-in').click();
    await newcomer.waitForURL(/\/onboarding/);
    const created = await withDb(async (db) =>
      (await db.query<{ google_sub: string; full_name: string }>('select google_sub, full_name from users where email = $1', [newEmail])).rows[0]
    );
    expect(created?.google_sub).toBe(`g-new-${stamp}`);
    expect(created?.full_name).toBe('ضيف جوجل');
    await newcomer.context().close();

    // 2. an existing account, same address: linked, and straight to its screens with no password
    const manager = await (await browser.newContext()).newPage();
    who = { sub: `g-manager-${stamp}`, email: DEMO.manager, verified: true, name: 'Manager' };
    await manager.goto('/login');
    await manager.getByTestId('google-sign-in').click();
    await manager.waitForURL(/\/dashboard/);
    const linked = await withDb(async (db) =>
      (await db.query<{ google_sub: string }>('select google_sub from users where email = $1', [DEMO.manager])).rows[0]
    );
    expect(linked?.google_sub).toBe(`g-manager-${stamp}`);
    await manager.context().close();

    // 3. another Google account with the manager's address cannot take the account over
    const intruder = await (await browser.newContext()).newPage();
    who = { sub: `g-other-${stamp}`, email: DEMO.manager, verified: true, name: 'Other' };
    await intruder.goto('/login');
    await intruder.getByTestId('google-sign-in').click();
    await intruder.waitForURL(/error=google_other_account/);
    await expect(intruder.locator('.error-text')).toBeVisible();

    // 4. an address Google has not verified is refused
    who = { sub: `g-unverified-${stamp}`, email: `e2e-unverified-${stamp}@example.test`, verified: false, name: 'X' };
    await intruder.goto('/login');
    await intruder.getByTestId('google-sign-in').click();
    await intruder.waitForURL(/error=google_unverified/);
    const none = await withDb(async (db) => (await db.query('select id from users where email = $1', [`e2e-unverified-${stamp}@example.test`])).rowCount);
    expect(none).toBe(0);
    await intruder.context().close();

    await withDb((db) => db.query('delete from users where email = $1', [newEmail]));
  });

  test('a staff invitation is accepted with Google for the invited address only', async ({ browser }) => {
    const stamp = Date.now();
    const email = `e2e-google-invite-${stamp}@example.test`;
    const token = `e2e-invite-${stamp}`;
    await withDb(async (db) => {
      const shop = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      await db.query(
        `insert into staff (id, merchant_id, user_id, email, full_name, role, branch_id, status, invite_token, invited_at, created_at, updated_at, is_platform_admin, admin_role)
         values ($1, $2, null, $3, null, 'cashier', $4, 'invited', $5, $6, $6, $6, 0, 'full')`,
        [`e2e-staff-${stamp}`, shop.merchant_id, email, shop.branch_id, token, new Date().toISOString()]
      );
    });
    try {
      const page = await (await browser.newContext()).newPage();
      // the wrong Google account: nothing is opened, the page says which address to use
      who = { sub: `g-wrong-${stamp}`, email: `e2e-someone-else-${stamp}@example.test`, verified: true, name: 'X' };
      await page.goto(`/invite/${token}`);
      await page.getByTestId('google-sign-in').click();
      await page.waitForURL(/error=google_mismatch/);
      await expect(page.getByTestId('invite-error')).toContainText(email);

      // the invited address: the account is opened, the invitation accepted, the cashier screen opens
      who = { sub: `g-invited-${stamp}`, email, verified: true, name: 'كاشير جوجل' };
      await page.getByTestId('google-sign-in').click();
      await page.waitForURL(/\/cashier/);
      const staff = await withDb(async (db) =>
        (await db.query<{ status: string }>('select status from staff where invite_token = $1 or email = $2 order by updated_at desc limit 1', [token, email])).rows[0]
      );
      expect(staff?.status).toBe('active');
      await page.context().close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from sessions where user_id in (select id from users where email = $1)', [email]);
        await db.query('delete from staff where email = $1', [email]);
        await db.query('delete from users where email = $1', [email]);
      });
    }
  });
});

test.describe('customers from orders', () => {
  test('orders are matched to the person by phone however it was typed, with a page per customer', async ({ page }) => {
    const stamp = Date.now();
    const { merchantId, branchId, member } = await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      const customer = (await db.query<{ phone: string; phone_key: string }>(
        'select phone, phone_key from customers where merchant_id = $1 and full_name = $2',
        [row.merchant_id, DEMO.customer]
      )).rows[0]!;
      return { merchantId: row.merchant_id, branchId: row.branch_id, member: customer };
    });
    // the member's number written two other ways, and a guest who never joined
    const digits = member.phone.replace(/\D/g, '');
    const dial = (await withDb(async (db) => (await db.query<{ country: string }>('select country from merchants where id = $1', [merchantId])).rows[0]!.country)) === 'EG' ? '20' : '966';
    const spaced = `+${dial}${digits.slice(1)}`.replace(/(\d{3})(?=\d)/g, '$1 ');
    const guestPhone = `0109${String(stamp).slice(-7)}`;
    const ids: string[] = [];
    await withDb(async (db) => {
      const add = async (phone: string, name: string, status: string, total: number, n: number) => {
        const id = `e2e-order-${stamp}-${n}`;
        ids.push(id);
        await db.query(
          `insert into orders (id, merchant_id, branch_id, order_number, mode, table_label, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
           values ($1, $2, $3, $4, 'dine_in', '3', $5, $6, $7, $8, $9, $10, $10)`,
          [id, merchantId, branchId, 900000 + n, name, phone, status, total, `e2e-${stamp}-${n}`, new Date(Date.now() - n * 60_000).toISOString()]
        );
      };
      await add(member.phone, DEMO.customer, 'served', 120, 1);
      await add(spaced, DEMO.customer, 'served', 80, 2);
      await add(member.phone, DEMO.customer, 'cancelled', 999, 3);
      await add(guestPhone, `ضيف ${stamp}`, 'served', 55, 4);
    });
    try {
      const keys = await withDb(async (db) => (await db.query<{ customer_key: string }>('select customer_key from orders where id = any($1)', [ids])).rows);
      expect(new Set(keys.map((row) => row.customer_key)).size).toBe(2);

      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/customers');
      await expect(page.getByTestId('customer-tabs')).toBeVisible();
      await expect(page.getByTestId('customer-row').filter({ hasText: `ضيف ${stamp}` })).toBeVisible();

      // the member: both orders under one person, the cancelled one not counted as spent
      await page.getByTestId('customer-row').filter({ hasText: DEMO.customer }).getByRole('link').first().click();
      await page.waitForURL(new RegExp(`/customers/${member.phone_key}`));
      await expect(page.getByTestId('stat-orders')).toContainText('2');
      await expect(page.getByTestId('stat-spent')).toContainText('200');
      await expect(page.getByTestId('customer-order')).toHaveCount(3);
      await expect(page.getByTestId('customer-card').first()).toBeVisible();

      // the guest who never joined has a page too, with no loyalty card
      await page.goto(`/customers/${guestPhone}`);
      await expect(page.getByTestId('stat-orders')).toContainText('1');
      await expect(page.getByTestId('customer-card')).toHaveCount(0);

      // the members tab still lists loyalty members with their balances
      await page.goto('/customers?tab=members');
      await expect(page.getByTestId('customer-filters')).toBeVisible();
    } finally {
      await withDb((db) => db.query('delete from orders where id = any($1)', [ids]));
    }
  });
});

test.describe('loyalty from menu orders', () => {
  test('a served order earns once, shows on the guest page, and can be taken back', async ({ page }) => {
    const stamp = Date.now();
    const orderId = `e2e-earn-${stamp}`;
    const token = `${stamp.toString(16)}`.padStart(32, 'e');
    const setup = await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      const customer = (await db.query<{ phone: string; phone_key: string }>(
        'select phone, phone_key from customers where merchant_id = $1 and full_name = $2',
        [row.merchant_id, DEMO.customer]
      )).rows[0]!;
      const program = (await db.query<{ id: string; type: string }>(
        'select id, type from programs where merchant_id = $1 and is_active = 1 order by created_at asc limit 1',
        [row.merchant_id]
      )).rows[0]!;
      const card = (await db.query<{ id: string; points: number; stamps: number; balance: string }>(
        `select c.id, c.points, c.stamps, c.balance from cards c join customers cu on cu.id = c.customer_id
          where c.merchant_id = $1 and c.program_id = $2 and cu.phone_key = $3 order by c.created_at asc limit 1`,
        [row.merchant_id, program.id, customer.phone_key]
      )).rows[0]!;
      const slug = (await db.query<{ slug: string }>('select menu_slug as slug from branches where id = $1', [row.branch_id])).rows[0]?.slug;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, $4, 'pickup', $5, $6, 'ready', 150, $7, now(), now())`,
        [orderId, row.merchant_id, row.branch_id, 910000 + (stamp % 1000), DEMO.customer, customer.phone, token]
      );
      return { merchantId: row.merchant_id, program, card, slug };
    });
    const balance = async () =>
      withDb(async (db) => (await db.query<{ points: number; stamps: number }>('select points, stamps from cards where id = $1', [setup.card.id])).rows[0]!);
    const isStamps = setup.program.type === 'stamps';
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders');
      const card = page.locator(`#order-${orderId}`);
      await card.locator('form:has(input[name="status"][value="served"]) button').first().click();
      await expect(card).toHaveCount(0);

      // one earn for this order: a stamp, or 150 points
      const earns = await withDb(async (db) =>
        (await db.query<{ id: string; points: number; stamps: number }>(`select id, points, stamps from transactions where order_id = $1 and type = 'earn'`, [orderId])).rows
      );
      expect(earns).toHaveLength(1);
      const after = await balance();
      if (isStamps) expect(Number(after.stamps)).toBe(Number(setup.card.stamps) + 1);
      else expect(Number(after.points)).toBe(Number(setup.card.points) + Number(earns[0]!.points));

      // the guest sees it on their order page
      if (setup.slug) {
        await page.goto(`/m/${setup.slug}/order/${token}`);
        await expect(page.getByTestId('order-loyalty')).toBeVisible();
      }

      // the log offers to take it back; two taps; then it is gone and the balance is back
      await page.goto('/log');
      const row = page.locator('tr', { hasText: `#${910000 + (stamp % 1000)}` }).first();
      await expect(row).toBeVisible();
      await row.getByTestId('reverse-open').click();
      await row.getByTestId('reverse-confirm').click();
      await expect(page.getByTestId('reverse-msg')).toBeVisible();
      const back = await balance();
      expect(Number(back.stamps)).toBe(Number(setup.card.stamps));
      expect(Number(back.points)).toBe(Number(setup.card.points));
      const refunds = await withDb(async (db) =>
        (await db.query(`select id from transactions where reverses_id = $1`, [earns[0]!.id])).rows
      );
      expect(refunds).toHaveLength(1);
    } finally {
      await withDb(async (db) => {
        await db.query(`delete from transactions where reverses_id in (select id from transactions where order_id = $1)`, [orderId]);
        await db.query(`delete from transactions where order_id = $1`, [orderId]);
        await db.query(`delete from orders where id = $1`, [orderId]);
        await db.query(`update cards set points = $2, stamps = $3, balance = $4 where id = $1`, [setup.card.id, setup.card.points, setup.card.stamps, setup.card.balance]);
      });
    }
  });

  test('a reversal never drives the balance below zero and alerts the owner', async ({ page }) => {
    const stamp = Date.now();
    const orderId = `e2e-short-${stamp}`;
    const { merchantId, cardId, saved } = await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      const customer = (await db.query<{ phone: string }>('select phone from customers where merchant_id = $1 and full_name = $2', [row.merchant_id, DEMO.customer])).rows[0]!;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, $4, 'pickup', $5, $6, 'served', 90, $7, now(), now())`,
        [orderId, row.merchant_id, row.branch_id, 920000 + (stamp % 1000), DEMO.customer, customer.phone, `e2e-short-${stamp}`]
      );
      const c = (await db.query<{ id: string; points: number; stamps: number; balance: string }>(
        `select c.id, c.points, c.stamps, c.balance from cards c join customers cu on cu.id = c.customer_id
          join programs p on p.id = c.program_id and p.is_active = 1
         where cu.full_name = $1 and c.merchant_id = $2 order by p.created_at asc limit 1`,
        [DEMO.customer, row.merchant_id]
      )).rows[0]!;
      return { merchantId: row.merchant_id, cardId: c.id, saved: c };
    });
    try {
      await withDb(async (db) => {
        await db.query(
          `insert into transactions (id, merchant_id, card_id, type, amount, points, stamps, note, order_id, created_at, points_after, stamps_after)
           values ($1, $2, $3, 'earn', 90, 90, 1, $5, $4, now(), 0, 0)`,
          [`e2e-tx-${stamp}`, merchantId, cardId, orderId, `e2e-short-${stamp}`]
        );
        // the customer already spent it all
        await db.query('update cards set points = 0, stamps = 0 where id = $1', [cardId]);
      });
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/log');
      const row = page.locator('tr', { hasText: `e2e-short-${stamp}` }).first();
      await row.getByTestId('reverse-open').click();
      await row.getByTestId('reverse-confirm').click();
      await expect(page.getByTestId('reverse-msg')).toBeVisible();
      const now = await withDb(async (db) => (await db.query<{ points: number; stamps: number }>('select points, stamps from cards where id = $1', [cardId])).rows[0]!);
      expect(Number(now.points)).toBe(0);
      expect(Number(now.stamps)).toBe(0);
      const alerts = await withDb(async (db) => (await db.query('select id from alerts where dedupe_key = $1', [`refund-shortfall:e2e-tx-${stamp}`])).rows);
      expect(alerts).toHaveLength(1);
      // a second take-back is refused: no button left on that row
      await page.goto('/log');
      await expect(page.locator('tr', { hasText: `e2e-short-${stamp}` }).first().getByTestId('reverse-open')).toHaveCount(0);
    } finally {
      await withDb(async (db) => {
        await db.query(`delete from transactions where reverses_id = $1 or id = $1`, [`e2e-tx-${stamp}`]);
        await db.query(`delete from orders where id = $1`, [orderId]);
        await db.query(`delete from alerts where dedupe_key = $1`, [`refund-shortfall:e2e-tx-${stamp}`]);
        await db.query(`update cards set points = $2, stamps = $3, balance = $4 where id = $1`, [cardId, saved.points, saved.stamps, saved.balance]);
      });
    }
  });
});

test.describe('orders board fixes', () => {
  test('cancel from the actions menu really cancels', async ({ page }) => {
    const id = `e2e-cancel-${Date.now()}`;
    await withDb(async (db) => {
      const row = (await db.query<{ merchant_id: string; branch_id: string }>(
        `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
        [DEMO.cashier]
      )).rows[0]!;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, 930001, 'pickup', 'e2e', 'preparing', 10, md5($1), now(), now())`,
        [id, row.merchant_id, row.branch_id]
      );
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders');
      const card = page.locator(`#order-${id}`);
      await card.locator('button[aria-haspopup="menu"]').click();
      await card.locator('form:has(input[name="status"][value="cancelled"]) button').click();
      await expect(card).toHaveCount(0);
      const status = await withDb(async (db) => (await db.query<{ status: string }>('select status from orders where id = $1', [id])).rows[0]!.status);
      expect(status).toBe('cancelled');
    } finally {
      await withDb((db) => db.query('delete from orders where id = $1', [id]));
    }
  });
});

test.describe('offers for some customers', () => {
  test('a first-order discount goes to a new number only, in the cart and on the order', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    await withDb((db) => db.query(`delete from rate_limits`));
    const tag = Date.now().toString(36);
    const offerName = `أول طلب ${tag}`;
    const newPhone = `0559${String(Date.now()).slice(-6)}`;
    const regular = `0558${String(Date.now()).slice(-6)}`;
    const pastId = `e2e-past-${tag}`;
    // the regular already had an order served
    await withDb(async (db) => {
      const branch = (await db.query<{ id: string }>('select id from branches where menu_slug = $1', [DEMO.menuSlug])).rows[0]!.id;
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, customer_phone, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, 950001, 'pickup', 'regular', $4, 'served', 40, md5($1), $5, $5)`,
        [pastId, merchantId, branch, regular, new Date(Date.now() - 5 * 86_400_000).toISOString()]
      );
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-first_order').click();
      const form = page.getByTestId('order-offer-form-order_discount');
      await expect(form.locator('input[name=audience][value=first_order]')).toBeChecked();
      await form.locator('input[name=name]').fill(offerName);
      await form.locator('input[name=min_subtotal]').fill('0');
      await form.locator('input[name=value]').fill('20');
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      await expect(page.getByTestId('order-offer-card').filter({ hasText: offerName }).getByTestId('order-offer-audience')).toBeVisible();

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      // shown to everyone, marked as first order
      await expect(guest.getByTestId('offer-card').filter({ hasText: offerName })).toContainText('لأول طلب');
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await guest.getByRole('button', { name: 'استلام' }).click();
      await expect(guest.getByTestId('cart-order-discount')).toHaveCount(0);
      await expect(guest.getByTestId('phone-offers-hint')).toBeVisible();
      const phone = guest.locator('input[name=customer_phone]');
      // a number that ordered before: no discount
      await phone.fill(regular);
      await guest.waitForTimeout(1200);
      await expect(guest.getByTestId('cart-order-discount')).toHaveCount(0);
      // a new number: the discount shows, and the order is charged with it
      await phone.fill(newPhone);
      await expect(guest.getByTestId('cart-order-discount')).toBeVisible();
      await guest.locator('input[name=customer_name]').fill('ضيف جديد');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      const placed = await withDb(async (db) =>
        (await db.query<{ order_offer_name: string | null; order_discount: string }>(
          `select order_offer_name, order_discount from orders where merchant_id = $1 and customer_phone = $2 order by created_at desc limit 1`,
          [merchantId, newPhone]
        )).rows[0]!
      );
      expect(placed.order_offer_name).toBe(offerName);
      expect(Number(placed.order_discount)).toBeGreaterThan(0);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchantId, offerName]);
        await db.query('delete from orders where id = $1 or (merchant_id = $2 and customer_phone = $3)', [pastId, merchantId, newPhone]);
      });
    }
  });
});

test.describe('balance expiry', () => {
  test('a balance left untouched past the program months expires in the daily run; an active one stays', async ({ page, request }) => {
    const tag = Date.now().toString(36);
    const setup = await withDb(async (db) => {
      const merchantId = (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id;
      const program = (await db.query<{ id: string; points_expire_months: number | null }>(
        `select id, points_expire_months from programs where merchant_id = $1 and type = 'points' and is_active = 1 order by created_at asc limit 1`,
        [merchantId]
      )).rows[0]!;
      const customerId = `e2e-exp-cu-${tag}`;
      const oldCard = `e2e-exp-old-${tag}`;
      const freshCard = `e2e-exp-new-${tag}`;
      const twoYears = new Date(Date.now() - 2 * 365 * 86_400_000).toISOString();
      for (const [id, when, code] of [[oldCard, twoYears, 'a'], [freshCard, new Date().toISOString(), 'b']] as const) {
        await db.query(`insert into customers (id, merchant_id, full_name, phone, created_at, updated_at) values ($1, $2, 'e2e expiry', $3, $4, $4)`, [
          `${customerId}-${code}`,
          merchantId,
          `055${code === 'a' ? 7 : 6}${String(Date.now()).slice(-6)}`,
          twoYears,
        ]);
        await db.query(
          `insert into cards (id, merchant_id, customer_id, program_id, card_number, card_code, points, stamps, status, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, 70, 0, 'active', $7, $7)`,
          [id, merchantId, `${customerId}-${code}`, program.id, `E2E${tag}${code}`.slice(0, 20), (Date.now().toString(16) + code + '0'.repeat(32)).slice(0, 32).replace(/[^a-f0-9]/g, 'f'), when]
        );
      }
      return { merchantId, program, customerId, oldCard, freshCard };
    });
    try {
      // the owner sets 12 months in the program
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto(`/programs/${setup.program.id}`);
      await page.getByTestId('points-expiry').selectOption('12');
      await page.getByRole('button', { name: /حفظ/ }).first().click();
      await expect.poll(async () => withDb(async (db) => (await db.query<{ m: number | null }>('select points_expire_months as m from programs where id = $1', [setup.program.id])).rows[0]!.m)).toBe(12);

      const run = await request.get('/api/cron/expiry');
      expect(run.status()).toBe(200);
      const cards = await withDb(async (db) => (await db.query<{ id: string; points: number }>('select id, points from cards where id = any($1)', [[setup.oldCard, setup.freshCard]])).rows);
      expect(Number(cards.find((c) => c.id === setup.oldCard)!.points)).toBe(0);
      expect(Number(cards.find((c) => c.id === setup.freshCard)!.points)).toBe(70);
      const rows = await withDb(async (db) => (await db.query<{ points: number }>(`select points from transactions where card_id = $1 and type = 'expire'`, [setup.oldCard])).rows);
      expect(rows.map((r) => Number(r.points))).toEqual([-70]);

      // the customer with a balance sees the day it would expire
      const code = await withDb(async (db) => (await db.query<{ card_code: string }>('select card_code from cards where id = $1', [setup.freshCard])).rows[0]!.card_code);
      await page.goto(`/card/${code}`);
      await expect(page.getByTestId('card-expiry')).toBeVisible();
    } finally {
      await withDb(async (db) => {
        await db.query('update programs set points_expire_months = $2 where id = $1', [setup.program.id, setup.program.points_expire_months]);
        await db.query('delete from transactions where card_id = any($1)', [[setup.oldCard, setup.freshCard]]);
        await db.query('delete from wallet_sync_queue where card_id = any($1)', [[setup.oldCard, setup.freshCard]]);
        await db.query('delete from cards where id = any($1)', [[setup.oldCard, setup.freshCard]]);
        await db.query('delete from customers where id = any($1)', [[`${setup.customerId}-a`, `${setup.customerId}-b`]]);
      });
    }
  });
});

test.describe('guest order fixes', () => {
  const merchantOf = async () =>
    withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
  const addLatte = async (guest: import('@playwright/test').Page) => {
    await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
    await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
    await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
  };

  test('two different people ordering pickup from the same phone get two orders', async ({ browser }) => {
    const merchant = await merchantOf();
    await withDb((db) => db.query('delete from rate_limits'));
    const tag = String(Date.now()).slice(-6);
    const people = [
      { name: `أحمد ${tag}`, phone: `0554${tag}` },
      { name: `منى ${tag}`, phone: `0553${tag}` },
    ];
    const guest = await browser.newPage();
    try {
      for (const person of people) {
        await guest.goto(`/m/${DEMO.menuSlug}`);
        await addLatte(guest);
        await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
        await guest.getByRole('button', { name: 'استلام' }).click();
        await guest.locator('input[name=customer_name]').fill(person.name);
        await guest.locator('input[name=customer_phone]').fill(person.phone);
        await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      }
      const rows = await withDb(async (db) =>
        (await db.query<{ customer_name: string }>(`select customer_name from orders where merchant_id = $1 and customer_phone = any($2)`, [merchant.id, people.map((p) => p.phone)])).rows
      );
      expect(rows.map((r) => r.customer_name).sort()).toEqual(people.map((p) => p.name).sort());
    } finally {
      await guest.close();
      await withDb((db) => db.query(`delete from orders where merchant_id = $1 and customer_phone = any($2)`, [merchant.id, people.map((p) => p.phone)]));
    }
  });

  test('outside opening hours the menu can be browsed but no order is sent', async ({ page }) => {
    const merchant = await merchantOf();
    const zone = merchant.timezone || 'Africa/Cairo';
    const clockIn = (hoursAhead: number) => {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Date.now() + hoursAhead * 3_600_000));
      return `${parts.find((p) => p.type === 'hour')!.value}:${parts.find((p) => p.type === 'minute')!.value}`;
    };
    const settings = JSON.parse(merchant.app_settings || '{}');
    const closed = { ...settings, menu: { ...(settings.menu ?? {}), ordersEnabled: true, opensAt: clockIn(2), closesAt: clockIn(3) } };
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify(closed), merchant.id]));
    try {
      await page.goto(`/m/${DEMO.menuSlug}`);
      await addLatte(page);
      await expect(page.getByTestId('closed-now')).toBeVisible();
      await expect(page.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeDisabled();
    } finally {
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]));
    }
  });
});

test.describe('email settings', () => {
  test('the owner turns the digest email off and picks its hour; the hourly run waits for that hour', async ({ page, request }) => {
    const merchant = await withDb(async (db) =>
      (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!
    );
    const zone = merchant.timezone || 'Africa/Cairo';
    const hourNow = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    const emailOf = async () => withDb(async (db) => JSON.parse((await db.query<{ s: string }>('select app_settings as s from merchants where id = $1', [merchant.id])).rows[0]!.s || '{}').email);
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/settings');
      await page.getByTestId('settings-tabs').getByRole('link', { name: 'الإيميلات' }).click();
      await page.getByTestId('digest-enabled').uncheck();
      // an hour still to come today (or the last one, late at night)
      const later = Math.min(hourNow + 1, 23);
      await page.getByTestId('digest-hour').selectOption(String(later));
      await page.getByTestId('email-settings').getByRole('button', { name: 'حفظ' }).click();
      await page.waitForURL(/saved=1/);
      expect(await emailOf()).toEqual({ digestEnabled: false, digestHour: later });

      if (later > hourNow) {
        await withDb((db) => db.query('delete from digests where merchant_id = $1', [merchant.id]));
        const early = await request.get('/api/cron/digest-hourly/3');
        expect(early.status()).toBe(200);
        expect((await early.json()).results.some((r: { merchantId: string }) => r.merchantId === merchant.id)).toBe(false);
      }
      // once its hour has come the digest is made (kept for the dashboard; no email: turned off)
      const settings = JSON.parse(merchant.app_settings || '{}');
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify({ ...settings, email: { digestEnabled: false, digestHour: 0 } }), merchant.id]));
      const due = await request.get('/api/cron/digest-hourly/3');
      const mine = (await due.json()).results.find((r: { merchantId: string }) => r.merchantId === merchant.id);
      expect(mine).toBeTruthy();
      expect(mine.status).not.toBe('sent');
    } finally {
      await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]));
    }
  });
});

test.describe('qa round 3', () => {
  const merchantRow = async () =>
    withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
  const openCartWithLatte = async (guest: import('@playwright/test').Page) => {
    await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
    await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
    await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
  };

  test('an offer set to another day of the week waits for its day', async ({ page }) => {
    const merchant = await merchantRow();
    const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: merchant.timezone || 'Africa/Cairo' }).format(new Date()) + 'T12:00:00Z').getUTCDay();
    const otherDay = (today + 2) % 7;
    const name = `عرض يوم ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/offers');
      await page.getByTestId('offer-type-order_discount').click();
      const form = page.getByTestId('order-offer-form-order_discount');
      await form.locator('input[name=name]').fill(name);
      await form.locator('input[name=min_subtotal]').fill('0');
      await form.locator('input[name=value]').fill('10');
      await form.getByTestId('offer-weekdays').locator(`input[value="${otherDay}"]`).check({ force: true });
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before && url.search.includes('saved=1')), form.getByRole('button', { name: 'اعمل العرض' }).click()]);
      const card = page.getByTestId('order-offer-card').filter({ hasText: name });
      await expect(card).toHaveAttribute('data-state', 'other_day');
      const stored = await withDb(async (db) => (await db.query<{ weekdays: string }>('select weekdays from order_offers where merchant_id = $1 and name_ar = $2', [merchant.id, name])).rows[0]!.weekdays);
      expect(stored).toBe(String(otherDay));
      // moved to today, it is on
      await withDb((db) => db.query('update order_offers set weekdays = $3 where merchant_id = $1 and name_ar = $2', [merchant.id, name, String(today)]));
      await page.reload();
      await expect(page.getByTestId('order-offer-card').filter({ hasText: name })).toHaveAttribute('data-state', 'live');
    } finally {
      await withDb((db) => db.query('delete from order_offers where merchant_id = $1 and name_ar = $2', [merchant.id, name]));
    }
  });

  test('delivery goes only to the listed areas, at each area fee', async ({ page, browser }) => {
    const merchant = await merchantRow();
    const settings = JSON.parse(merchant.app_settings || '{}');
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify({ ...settings, menu: { ...(settings.menu ?? {}), ordersEnabled: true, deliveryEnabled: true, deliveryFee: 15, deliveryMin: 0, opensAt: '', closesAt: '' } }), merchant.id]));
    const phone = `0552${String(Date.now()).slice(-6)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders/settings');
      const zones = page.getByTestId('delivery-zones');
      await zones.getByTestId('zone-add').click();
      await zones.getByTestId('zone-row').nth(0).locator('input').nth(0).fill('العليا');
      await zones.getByTestId('zone-row').nth(0).locator('input').nth(1).fill('12');
      await zones.getByTestId('zone-add').click();
      await zones.getByTestId('zone-row').nth(1).locator('input').nth(0).fill('الملز');
      await zones.getByTestId('zone-row').nth(1).locator('input').nth(1).fill('20');
      await page.getByTestId('orders-settings').getByRole('button', { name: /حفظ/ }).first().click();
      await expect.poll(async () => (await merchantRow()).app_settings?.includes('الملز')).toBe(true);

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await openCartWithLatte(guest);
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await guest.getByRole('button', { name: 'دليفري' }).click();
      await guest.getByTestId('delivery-zone').selectOption('الملز');
      await guest.locator('input[name=customer_name]').fill('ضيف المنطقة');
      await guest.locator('input[name=customer_phone]').fill(phone);
      await guest.locator('input[name=delivery_street]').fill('شارع 10 عمارة 4');
      await guest.locator('input[name=delivery_floor]').fill('الدور 2 شقة 5');
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      await guest.close();
      const fee = await withDb(async (db) => (await db.query<{ delivery_fee: string }>('select delivery_fee from orders where merchant_id = $1 and customer_phone = $2', [merchant.id, phone])).rows[0]!.delivery_fee);
      expect(Number(fee)).toBe(20);
    } finally {
      await withDb(async (db) => {
        await db.query('delete from orders where merchant_id = $1 and customer_phone = $2', [merchant.id, phone]);
        await db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]);
      });
    }
  });

  test('the back button closes the cart and keeps it; a card opened on this phone is offered again', async ({ page }) => {
    await page.goto(`/m/${DEMO.menuSlug}`);
    await openCartWithLatte(page);
    await expect(page.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/m/${DEMO.menuSlug}`));
    await expect(page.getByRole('button', { name: /كمّل الطلب/ })).toHaveCount(0);
    await page.getByRole('button', { name: /عرض السلة/ }).first().click();
    await expect(page.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeEnabled();

    const code = await withDb(async (db) =>
      (await db.query<{ card_code: string }>(`select c.card_code from cards c join customers cu on cu.id = c.customer_id where cu.full_name = $1 and c.card_code is not null limit 1`, [DEMO.customer])).rows[0]!.card_code
    );
    await page.goto(`/card/${code}`);
    await page.goto(`/m/${DEMO.menuSlug}`);
    await expect(page.getByTestId('saved-card')).toHaveAttribute('href', `/card/${code}`);
  });

  test('the cashier can send a customer their card link on WhatsApp', async ({ page }) => {
    await signIn(page, DEMO.cashier, DEMO.password);
    await page.goto('/cashier?q=0551000001');
    const link = page.getByTestId('send-card-whatsapp');
    await expect(link).toBeVisible();
    expect(await link.getAttribute('href')).toContain('https://wa.me/966551000001?text=');
  });
});

test.describe('sizes and types', () => {
  test('a size group made once is priced on the item; the size is the item price and its offer applies', async ({ page, browser }) => {
    const merchantId = await withDb(async (db) => (await db.query<{ id: string }>(`select id from merchants where slug = 'al-waha-demo'`)).rows[0]!.id);
    const groupName = `حجم ${Date.now().toString(36)}`;
    const guestName = `ضيف ${groupName}`;
    const itemName = 'لاتيه';
    const offerId = newId();
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fresh.getByTestId('addon-kind').locator('input[value=variants]').check();
      await fillGroup(fresh, groupName, [['صغير'], ['كبير']]);
      // the large one starts ticked for the guest
      await fresh.getByTestId('editor-row').nth(1).getByTestId('editor-default').check();
      await expect(fresh.getByTestId('addon-rule-sentence')).toContainText('واحد بس');
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      expect(await withDb(async (db) => (await db.query<{ name_ar: string }>('select o.name_ar from addon_options o join addon_groups g on g.id = o.group_id where g.name_ar = $1 and o.is_default = 1', [groupName])).rows.map((row) => row.name_ar))).toEqual(['كبير']);

      // on the item: pick the group, price small 30 and large 50
      await page.goto('/menu/items');
      await page.getByText(itemName, { exact: true }).first().click();
      const variants = page.getByTestId('item-variants');
      await variants.getByTestId('add-variant-group').selectOption({ index: 1 });
      const group = variants.getByTestId('item-variant-group').filter({ hasText: groupName });
      await group.getByTestId('variant-price').nth(0).fill('30');
      await group.getByTestId('variant-price').nth(1).fill('50');
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // a 20% offer on the item
      await withDb(async (db) => {
        const item = (await db.query<{ id: string }>('select id from menu_items where merchant_id = $1 and name_ar = $2 limit 1', [merchantId, itemName])).rows[0]!;
        await db.query(
          `insert into offers (id, merchant_id, name_ar, kind, value, scope, is_active, sort_order, created_at, updated_at) values ($1, $2, 'عرض الحجم', 'percent', 20, 'items', 1, 0, now()::text, now()::text)`,
          [offerId, merchantId]
        );
        await db.query('insert into offer_targets (id, merchant_id, offer_id, item_id) values ($1, $2, $3, $4)', [newId(), merchantId, offerId, item.id]);
      });

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await guest.locator('article').getByText(itemName, { exact: true }).first().click();
      const sizes = guest.getByTestId('sheet-group').filter({ hasText: groupName });
      // full prices after the offer, not "+"
      await expect(sizes.getByTestId('sheet-option').nth(1)).toContainText('40');
      await expect(sizes.getByTestId('sheet-option').nth(1)).toHaveAttribute('aria-pressed', 'true');
      await expect(guest.getByRole('button', { name: /أضف للسلة/ }).first()).toContainText('40');
      // the order is charged the same on the server
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByRole('button', { name: /كمّل الطلب/ }).first().click();
      await guest.getByRole('button', { name: 'استلام' }).click();
      await guest.locator('input[name=customer_name]').fill(guestName);
      await Promise.all([guest.waitForURL(/\/order\//, { timeout: 30_000 }), guest.getByRole('button', { name: /إرسال الطلب/ }).click()]);
      const line = await withDb(async (db) =>
        (await db.query<{ unit_price: string; original_price: string | null }>(
          `select i.unit_price, i.original_price from order_items i join orders o on o.id = i.order_id where o.merchant_id = $1 and o.customer_name = $2`,
          [merchantId, guestName]
        )).rows[0]!
      );
      expect(Number(line.unit_price)).toBe(40);
      expect(Number(line.original_price)).toBe(50);
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from offer_targets where offer_id = $1', [offerId]);
        await db.query('delete from offers where id = $1', [offerId]);
        await db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchantId, groupName]);
        await db.query('delete from orders where merchant_id = $1 and customer_name = $2', [merchantId, guestName]);
      });
    }
  });
});

test.describe('qa round 4', () => {
  const merchantRow = async () =>
    withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null; logo_url: string | null; phone: string | null }>(`select id, timezone, app_settings, logo_url, phone from merchants where slug = 'al-waha-demo'`)).rows[0]!);
  const restore = (merchant: { id: string; app_settings: string | null }) =>
    withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]));

  test('search finds an item in any section, not just the open one', async ({ page }) => {
    await page.goto(`/m/${DEMO.menuSlug}`);
    await page.getByRole('searchbox').fill('براوني');
    await expect(page.locator('article').getByText('براوني', { exact: true }).first()).toBeVisible();
  });

  test('a cart line can have its choices changed without adding a second line', async ({ page, browser }) => {
    const merchant = await merchantRow();
    const groupName = `السكر ${Date.now().toString(36)}`;
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/addons');
      const fresh = page.getByTestId('addon-new');
      if ((await fresh.getAttribute('open')) === null) await fresh.locator('summary').click();
      await fillGroup(fresh, groupName, [['بدون سكر'], ['سكر زيادة']]);
      const before = page.url();
      await Promise.all([page.waitForURL((url) => url.href !== before), fresh.getByRole('button', { name: 'احفظ المجموعة' }).click()]);
      await page.goto('/menu/items');
      await page.getByText('لاتيه', { exact: true }).first().click();
      await page.getByTestId('item-addons').getByTestId('add-addon-group').selectOption({ label: groupName });
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByTestId('sheet-option').filter({ hasText: 'بدون سكر' }).click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await guest.getByTestId('cart-line-edit').click();
      await guest.getByTestId('sheet-option').filter({ hasText: 'بدون سكر' }).click();
      await guest.getByTestId('sheet-option').filter({ hasText: 'سكر زيادة' }).click();
      await guest.getByRole('button', { name: /احفظ التعديل/ }).first().click();
      await expect(guest.getByTestId('cart-line-edit')).toHaveCount(1);
      await expect(guest.getByText('سكر زيادة').first()).toBeVisible();
      await expect(guest.getByText('بدون سكر')).toHaveCount(0);
      await guest.close();
    } finally {
      await withDb((db) => db.query('delete from addon_groups where merchant_id = $1 and name_ar = $2', [merchant.id, groupName]));
    }
  });

  test('delivery areas are saved even when the fields were filled without typing events', async ({ page }) => {
    const merchant = await merchantRow();
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/orders/settings');
      const zones = page.getByTestId('delivery-zones');
      await zones.getByTestId('zone-add').click();
      const row = zones.getByTestId('zone-row').last();
      // as a browser autofill or a translation tool would: the value changes but React hears nothing
      await row.locator('input').nth(0).evaluate((el: HTMLInputElement) => { el.value = 'حي النخيل'; });
      await row.locator('input').nth(1).evaluate((el: HTMLInputElement) => { el.value = '١٨'; });
      await page.getByTestId('orders-settings').getByRole('button', { name: /حفظ/ }).first().click();
      await expect.poll(async () => JSON.parse((await merchantRow()).app_settings || '{}').menu?.deliveryZones ?? []).toContainEqual({ name: 'حي النخيل', fee: 18 });
    } finally {
      await restore(merchant);
    }
  });

  test('the owner uploads a shop logo', async ({ page }) => {
    const merchant = await merchantRow();
    // a 1x1 PNG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/design');
      const section = page.getByTestId('shop-logo');
      await section.locator('input[type=file][name=logo]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
      await Promise.all([page.waitForURL(/saved=1/), section.getByRole('button', { name: 'ارفع اللوجو' }).click()]);
      await expect.poll(async () => (await merchantRow()).logo_url).not.toBe(merchant.logo_url);
      await expect(section.locator('img')).toBeVisible();
    } finally {
      await withDb((db) => db.query('update merchants set logo_url = $1 where id = $2', [merchant.logo_url, merchant.id]));
    }
  });

  test('a meal can be renamed from the meals page and deleted', async ({ page }) => {
    const merchant = await merchantRow();
    const mealId = newId();
    const name = `وجبة ${Date.now().toString(36)}`;
    await withDb(async (db) => {
      const section = (await db.query<{ section_id: string }>('select section_id from menu_items where merchant_id = $1 and name_ar = $2 limit 1', [merchant.id, 'لاتيه'])).rows[0]!;
      await db.query(`insert into menu_items (id, merchant_id, section_id, name_ar, price, kind, created_at, updated_at) values ($1, $2, $3, $4, 40, 'meal', now()::text, now()::text)`, [mealId, merchant.id, section.section_id, name]);
    });
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/meals');
      const card = page.locator('div').filter({ has: page.getByTestId('meal-edit') }).filter({ hasText: name }).last();
      await card.getByTestId('meal-edit').click();
      await page.getByRole('dialog').locator('input[name=name_ar]').fill(`${name} الكبيرة`);
      await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(async () => withDb(async (db) => (await db.query<{ name_ar: string }>('select name_ar from menu_items where id = $1', [mealId])).rows[0]?.name_ar)).toBe(`${name} الكبيرة`);

      await page.goto('/menu/meals');
      const again = page.locator('div').filter({ has: page.getByTestId('meal-delete') }).filter({ hasText: name }).last();
      await again.getByTestId('meal-delete').click();
      await again.getByTestId('meal-delete-confirm').click();
      await expect.poll(async () => withDb(async (db) => (await db.query('select 1 from menu_items where id = $1', [mealId])).rowCount)).toBe(0);
    } finally {
      await withDb((db) => db.query('delete from menu_items where id = $1', [mealId]));
    }
  });

  test('opening hours per day close the menu on a closed day; social links show on the menu', async ({ page, browser }) => {
    const merchant = await merchantRow();
    const zone = merchant.timezone || 'Africa/Cairo';
    const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date()) + 'T12:00:00Z').getUTCDay();
    const settings = JSON.parse(merchant.app_settings || '{}');
    await withDb((db) => db.query('update merchants set app_settings = $1 where id = $2', [JSON.stringify({ ...settings, menu: { ...(settings.menu ?? {}), ordersEnabled: true, opensAt: '', closesAt: '' } }), merchant.id]));
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/details');
      const week = page.getByTestId('week-hours');
      if ((await week.getAttribute('open')) === null) await week.locator('summary').click();
      await page.getByTestId('week-hours-on').check();
      // Saturday is listed first
      await week.getByTestId('week-day').nth(today === 6 ? 0 : today + 1).locator(`input[name=wh_closed_${today}]`).check();
      await page.getByTestId('socials').locator('input[name=social_instagram]').fill('@taptik.demo');
      await page.getByTestId('socials').getByRole('button', { name: /حفظ/ }).or(page.locator('form', { has: page.getByTestId('socials') }).getByRole('button', { name: /حفظ/ })).first().click();
      await expect.poll(async () => JSON.parse((await merchantRow()).app_settings || '{}').menu?.weekHours?.[today]?.closed ?? false).toBe(true);

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await expect(guest.getByTestId('menu-social').first()).toHaveAttribute('href', 'https://instagram.com/taptik.demo');
      await guest.locator('article').getByText('لاتيه', { exact: true }).first().click();
      await guest.getByRole('button', { name: /أضف للسلة/ }).first().click();
      await guest.getByRole('button', { name: /عرض السلة/ }).first().click();
      await expect(guest.getByTestId('closed-now')).toBeVisible();
      await expect(guest.getByRole('button', { name: /كمّل الطلب/ }).first()).toBeDisabled();
      await guest.close();
    } finally {
      await restore(merchant);
    }
  });

  test('a guest reading in English sees the English shop name and branch address', async ({ page, browser, baseURL }) => {
    const merchant = await merchantRow();
    const branch = await withDb(async (db) => (await db.query<{ id: string; address_en: string | null }>('select id, address_en from branches where menu_slug = $1', [DEMO.menuSlug])).rows[0]!);
    try {
      // written straight to the table first; the save below clears the menu cache
      await withDb((db) => db.query('update branches set address_en = $1 where id = $2', ['King Fahd Road, Riyadh', branch.id]));
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/settings');
      await page.locator('input[name=name_en]').fill('Al Waha Cafe');
      if (!(await page.locator('input[name=phone]').inputValue())) await page.locator('input[name=phone]').fill('0551234567');
      await page.getByTestId('merchant-form').getByRole('button', { name: /حفظ/ }).click();
      await expect.poll(async () => JSON.parse((await merchantRow()).app_settings || '{}').menu?.nameEn).toBe('Al Waha Cafe');

      const context = await browser.newContext();
      await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', url: baseURL! }]);
      const guest = await context.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await expect(guest.getByText('Al Waha Cafe').first()).toBeVisible();
      await expect(guest.getByText('King Fahd Road, Riyadh').first()).toBeVisible();
      await context.close();
    } finally {
      await restore(merchant);
      await withDb((db) => db.query('update merchants set phone = $1 where id = $2', [merchant.phone, merchant.id]));
      await withDb((db) => db.query('update branches set address_en = $1 where id = $2', [branch.address_en, branch.id]));
    }
  });
});

test.describe('menu promo box', () => {
  test('the box lives on the offers page and, linked to an offer, shows only while that offer runs', async ({ page, browser }) => {
    const merchant = await withDb(async (db) => (await db.query<{ id: string; timezone: string | null; app_settings: string | null }>(`select id, timezone, app_settings from merchants where slug = 'al-waha-demo'`)).rows[0]!);
    const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: merchant.timezone || 'Africa/Cairo' }).format(new Date()) + 'T12:00:00Z').getUTCDay();
    const offerId = newId();
    const title = `إعلان ${Date.now().toString(36)}`;
    await withDb((db) =>
      db.query(
        `insert into order_offers (id, merchant_id, name_ar, type, min_subtotal, kind, value, modes, is_active, weekdays, created_at, updated_at)
         values ($1, $2, 'عرض الإعلان', 'order_discount', 0, 'percent', 10, 'table,pickup,delivery', 1, $3, now()::text, now()::text)`,
        [offerId, merchant.id, String((today + 2) % 7)]
      )
    );
    try {
      await signIn(page, DEMO.owner, DEMO.password);
      await page.goto('/menu/details');
      await expect(page.locator('input[name=promoTitle]')).toHaveCount(0);

      await page.goto('/menu/offers');
      const box = page.getByTestId('menu-promo');
      await box.locator('input[name=promoTitle]').fill(title);
      await box.getByTestId('menu-promo-offer').selectOption(offerId);
      await Promise.all([page.waitForURL(/saved=1/), box.getByRole('button', { name: 'احفظ المربع' }).click()]);
      await expect(page.getByTestId('menu-promo-status')).toHaveAttribute('data-status', 'promoHiddenNow');

      const guest = await browser.newPage();
      await guest.goto(`/m/${DEMO.menuSlug}`);
      await expect(guest.getByText(title)).toHaveCount(0);

      // the offer moved to today (saving the box again clears the menu cache): the box shows
      await withDb((db) => db.query('update order_offers set weekdays = $1 where id = $2', [String(today), offerId]));
      await page.goto('/menu/offers');
      await Promise.all([page.waitForURL(/saved=1/), page.getByTestId('menu-promo').getByRole('button', { name: 'احفظ المربع' }).click()]);
      await expect(page.getByTestId('menu-promo-status')).toHaveAttribute('data-status', 'promoShownNow');
      await guest.reload();
      await expect(guest.getByText(title).first()).toBeVisible();
      await guest.close();
    } finally {
      await withDb(async (db) => {
        await db.query('delete from order_offers where id = $1', [offerId]);
        await db.query('update merchants set app_settings = $1 where id = $2', [merchant.app_settings, merchant.id]);
      });
    }
  });
});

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
      await expect(panel).toContainText('مخفي دلوقتي');
      await panel.getByRole('button', { name: 'اظهره للعملاء' }).click();
      await expect(page.getByTestId('wallet-button-switch')).toContainText('ظاهر لكل العملاء');
      await expect.poll(async () => withDb(async (db) => (await db.query<{ value: string }>(`select value from platform_settings where key = 'wallet_button_public'`)).rows[0]?.value)).toBe('1');
      await page.getByTestId('wallet-button-switch').getByRole('button', { name: 'اخفيه' }).click();
      await expect(page.getByTestId('wallet-button-switch')).toContainText('مخفي دلوقتي');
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

