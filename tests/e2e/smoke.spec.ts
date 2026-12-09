import { createHash } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { DEMO, OTHER, withDb } from './db';

/** Signs in through the real form; returns the page on wherever sign-in landed. */
async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 }),
    page.click('form[action="/api/login"] button[type=submit]'),
  ]);
  return page;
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
    await page.goto('/admin');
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
