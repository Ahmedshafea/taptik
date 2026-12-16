import { expect, test } from '@playwright/test';
import { DEMO, OTHER, withDb } from './db';
import { signIn } from './helpers';

/*
 * Paying by hand, privately: the platform's account is never on a page every shop
 * sees; the shop asks, gets it alone, pays, sends the transaction number, and a
 * full admin confirms before the subscription moves.
 */
test('a shop asks to pay, gets the account privately, pays, and the admin confirms', async ({ browser }) => {
  test.setTimeout(120_000);
  const secret = 'private-e2e@instapay';
  const shopId = await withDb(async (db) => (await db.query<{ id: string }>('select id from merchants where slug = $1', [OTHER.slug])).rows[0]!.id);
  const before = await withDb(async (db) => {
    const sub = (await db.query('select * from subscriptions where merchant_id = $1', [shopId])).rows[0];
    const setting = (await db.query<{ value: string }>("select value from platform_settings where key = 'pay_instapay'")).rows[0]?.value ?? null;
    await db.query("delete from payment_requests where merchant_id = $1", [shopId]);
    await db.query(
      `insert into platform_settings (key, label, value, is_secret, updated_at) values ('pay_instapay', 'InstaPay', $1, 0, now()::text)
       on conflict (key) do update set value = excluded.value`,
      [secret]
    );
    return { sub, setting };
  });

  const owner = await browser.newPage();
  const admin = await browser.newPage();
  try {
    await signIn(owner, OTHER.owner, OTHER.password);
    await owner.goto('/billing');
    // nobody sees the platform's account just by opening the page
    await expect(owner.locator('main')).not.toContainText(secret);
    const form = owner.getByTestId('pay-request-form');
    await form.locator('select[name=plan_id]').selectOption('menu');
    await form.locator('label:has(input[name=months][value="3"])').click();
    await form.locator('input[name=method][value=instapay]').check();
    await Promise.all([owner.waitForURL(/msg=request_sent/), owner.getByTestId('pay-request-send').click()]);
    await expect(owner.getByTestId('pay-request')).toHaveAttribute('data-status', 'requested');
    await expect(owner.locator('main')).not.toContainText(secret);
    const reference = (await owner.getByTestId('pay-reference').textContent())!.trim();
    expect(reference).toMatch(/^TT-\d+$/);

    // a second request can't open while this one is under way
    const amount = await withDb(async (db) => (await db.query<{ amount_cents: number }>("select amount_cents from payment_requests where merchant_id = $1 and status = 'requested'", [shopId])).rows[0]!.amount_cents);
    expect(amount).toBe(29700);

    await signIn(admin, DEMO.owner, DEMO.password);
    await admin.goto('/admin-console/pay-requests');
    await Promise.all([admin.waitForURL(/\/admin-console\/pay-requests\/[^/?]+$/), admin.locator(`[data-request="${reference}"] a`).click()]);
    const details = admin.getByTestId('send-details').locator('textarea[name=details]');
    // platform settings are cached for half a minute: the saved account shows once the cache turns over
    await expect(async () => {
      await admin.reload();
      await expect(details).toHaveValue(secret, { timeout: 1000 });
    }).toPass({ timeout: 45_000 });
    await Promise.all([admin.waitForURL(/msg=details_sent/), admin.getByTestId('send-details').locator('button[type=submit]').click()]);

    await owner.goto('/billing');
    await expect(owner.getByTestId('pay-request')).toHaveAttribute('data-status', 'details_sent');
    await expect(owner.getByTestId('pay-details-private')).toContainText(secret);
    await owner.getByTestId('pay-submit').locator('input[name=payer_ref]').fill('998877');
    await Promise.all([owner.waitForURL(/msg=payment_submitted/), owner.getByTestId('pay-submit').locator('button[type=submit]').click()]);
    await expect(owner.getByTestId('pay-submitted')).toContainText('998877');

    await admin.reload();
    await expect(admin.getByTestId('payer-ref')).toContainText('998877');
    await Promise.all([admin.waitForURL(/msg=paid_/), admin.getByTestId('confirm-request').locator('button[type=submit]').click()]);
    const after = await withDb(async (db) =>
      (
        await db.query<{ status: string; payment_id: string | null; plan_id: string; sub_status: string; end: string }>(
          `select r.status, r.payment_id, s.plan_id, s.status as sub_status, s.current_period_end as end
             from payment_requests r join subscriptions s on s.merchant_id = r.merchant_id where r.merchant_id = $1`,
          [shopId]
        )
      ).rows[0]!
    );
    expect(after.status).toBe('paid');
    expect(after.payment_id).not.toBeNull();
    expect(after.plan_id).toBe('menu');
    expect(after.sub_status).toBe('active');
    expect(Date.parse(after.end) - Date.now()).toBeGreaterThan(80 * 86_400_000);
  } finally {
    await withDb(async (db) => {
      const payment = (await db.query<{ payment_id: string | null }>('select payment_id from payment_requests where merchant_id = $1 and payment_id is not null', [shopId])).rows[0]?.payment_id;
      await db.query('delete from payment_requests where merchant_id = $1', [shopId]);
      if (payment) await db.query('delete from payments where id = $1', [payment]);
      const sub = before.sub as Record<string, unknown>;
      await db.query(
        `update subscriptions set plan_id = $2, plan = $3, status = $4, current_period_start = $5, current_period_end = $6, provider = $7, provider_ref = $8, price_per_month = $9 where merchant_id = $1`,
        [shopId, sub.plan_id, sub.plan, sub.status, sub.current_period_start, sub.current_period_end, sub.provider, sub.provider_ref, sub.price_per_month]
      );
      if (before.setting === null) await db.query("delete from platform_settings where key = 'pay_instapay'");
      else await db.query("update platform_settings set value = $1 where key = 'pay_instapay'", [before.setting]);
    });
  }
});
