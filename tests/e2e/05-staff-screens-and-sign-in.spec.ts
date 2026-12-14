import { expect, test } from '@playwright/test';
import { DEMO, newId, tablePath, withDb } from './db';
import { signIn } from './helpers';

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
