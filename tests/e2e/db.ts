import { createHmac, randomBytes, randomUUID, scryptSync } from 'node:crypto';
import pg from 'pg';

/** The test's own connection to the app's database, for setup and for checking what was stored. */
export async function withDb<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL must point at the database the app under test uses.');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$16384$${salt}$${scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex')}`;
}

export const newId = () => randomUUID();

/** The demo shop from `npm run db:seed`, and a second shop the setup adds. */
export const DEMO = {
  password: 'Demo@2026',
  owner: 'owner@demo.local',
  manager: 'manager@demo.local',
  cashier: 'cashier@demo.local',
  menuSlug: 'al-waha-malaz',
  item: 'لاتيه',
  customer: 'سارة المطيري',
};

export const OTHER = {
  password: 'Other#Shop2026',
  owner: 'owner@other-shop.test',
  slug: 'e2e-other-shop',
  menuSlug: 'e2e-other-branch',
  item: 'شاي الاختبار السري',
  customer: 'عميل المحل التاني',
};

/** The table-link secret the setup stores (plain, as a local copy keeps it): see src/lib/table-link.ts. */
export const TABLE_LINK_SECRET = 'e2e-table-link-secret';

/** A table's QR address, signed the way the QR page signs it, so the order may join that table's open order. */
export async function tablePath(menuSlug: string, label: string | number): Promise<string> {
  const branchId = await withDb(async (db) => (await db.query<{ id: string }>('select id from branches where menu_slug = $1', [menuSlug])).rows[0]?.id);
  const key = createHmac('sha256', TABLE_LINK_SECRET).update(`table:${branchId}:${String(label).trim()}`).digest('base64url').slice(0, 16);
  return `/m/${menuSlug}?table=${encodeURIComponent(String(label))}&k=${key}`;
}
