import { expect, test } from '@playwright/test';
import { DEMO, withDb } from './db';

/* Like delivery apps: the guest cancels while the order is new and fresh; after that, through the shop. */
test('a guest cancels a new order in the first minutes, and not once the shop started or the time is up', async ({ page }) => {
  const stamp = Date.now();
  const ids = { fresh: `e2e-cancel-fresh-${stamp}`, old: `e2e-cancel-old-${stamp}`, started: `e2e-cancel-started-${stamp}` };
  const tokens = await withDb(async (db) => {
    const row = (await db.query<{ merchant_id: string; branch_id: string }>(
      `select s.merchant_id, s.branch_id from staff s join users u on u.id = s.user_id where u.email = $1`,
      [DEMO.cashier]
    )).rows[0]!;
    const rows: [string, string, string, number][] = [
      [ids.fresh, 'new', new Date().toISOString(), 970001],
      [ids.old, 'new', new Date(Date.now() - 10 * 60_000).toISOString(), 970002],
      [ids.started, 'preparing', new Date().toISOString(), 970003],
    ];
    for (const [id, status, created, number] of rows) {
      await db.query(
        `insert into orders (id, merchant_id, branch_id, order_number, mode, customer_name, status, total, tracking_token, created_at, updated_at)
         values ($1, $2, $3, $4, 'pickup', 'سارة', $5, 24, md5($1), $6, $6)`,
        [id, row.merchant_id, row.branch_id, number, status, created]
      );
    }
    const found = (await db.query<{ id: string; tracking_token: string }>('select id, tracking_token from orders where id = any($1)', [Object.values(ids)])).rows;
    return Object.fromEntries(found.map((r) => [r.id, r.tracking_token]));
  });

  try {
    await page.goto(`/m/al-waha-malaz/order/${tokens[ids.fresh]}`);
    const box = page.getByTestId('guest-cancel');
    await box.locator('summary').click();
    await box.locator('input[name=reason][value=wrong]').check();
    await Promise.all([page.waitForURL(/cancel=done/), page.getByTestId('guest-cancel-confirm').click()]);
    await expect(page.getByTestId('cancel-note')).toHaveAttribute('data-note', 'done');
    await expect(page.getByTestId('guest-cancel')).toHaveCount(0);
    const after = await withDb(async (db) => ({
      status: (await db.query<{ status: string }>('select status from orders where id = $1', [ids.fresh])).rows[0]!.status,
      alert: (await db.query<{ n: number }>("select count(*)::int as n from alerts where dedupe_key = $1", [`guest-cancel:${ids.fresh}`])).rows[0]!.n,
    }));
    expect(after.status).toBe('cancelled');
    expect(after.alert).toBe(1);

    // ten minutes later, or once the shop started: no button on the page
    await page.goto(`/m/al-waha-malaz/order/${tokens[ids.old]}`);
    await expect(page.getByTestId('guest-cancel')).toHaveCount(0);
    await page.goto(`/m/al-waha-malaz/order/${tokens[ids.started]}`);
    await expect(page.getByTestId('guest-cancel')).toHaveCount(0);
  } finally {
    await withDb(async (db) => {
      await db.query('delete from alerts where dedupe_key = any($1)', [Object.values(ids).map((id) => `guest-cancel:${id}`)]);
      await db.query('delete from orders where id = any($1)', [Object.values(ids)]);
    });
  }
});
