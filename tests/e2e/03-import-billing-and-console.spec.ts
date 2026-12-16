import { expect, test } from '@playwright/test';
import { DEMO, newId, withDb } from './db';
import { signIn } from './helpers';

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
    const PAYMOB_KEYS = ['paymob_api_key', 'paymob_public_key', 'paymob_hmac_secret', 'paymob_integration_id', 'paymob_wallet_integration_id', 'paymob_enabled'];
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
      // saved keys alone don't switch online payment on: subscriptions stay paid by hand until the admin says so
      await expect(page.getByTestId('paymob-status')).toHaveAttribute('data-ready', '1');
      await expect(page.getByTestId('paymob-status')).toHaveAttribute('data-live', '0');
      await Promise.all([page.waitForURL(/paymob=switched_on/), page.getByTestId('paymob-switch').locator('button').click()]);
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
