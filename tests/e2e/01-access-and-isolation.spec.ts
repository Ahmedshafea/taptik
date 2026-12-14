import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { DEMO, OTHER, withDb } from './db';
import { signIn, status } from './helpers';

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
