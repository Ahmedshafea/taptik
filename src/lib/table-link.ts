import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { one, run, unscoped } from './db';
import { openSetting, sealSetting } from './secret-box';

/**
 * Signed table links. A table's QR code carries `?table=<label>&k=<key>`, where the
 * key is an HMAC of the branch and the label. Only an order sent with a valid key
 * joins the order already open at that table (and gets its tracking page): changing
 * `table=` in the address by hand gives no key, so it can neither read nor add to
 * another table's order. Such an order still reaches the kitchen, as its own order.
 *
 * The secret is made once and kept, sealed, in platform_settings, so every host
 * (Vercel, Cloudflare, local) signs the same keys without a new environment variable.
 * Changing it would turn every printed table QR into an unsigned one.
 */
const SETTING_KEY = 'table_link_secret';
const KEY_LENGTH = 16;

let cached: string | null = null;
let warned = false;

/**
 * The signing secret, or null when it cannot be read (for example a stored, sealed
 * value and a changed SETTINGS_ENCRYPTION_KEY). Then links are printed unsigned and no
 * order joins a table's open order: the menu keeps working, only the joining stops.
 */
async function secret(): Promise<string | null> {
  if (cached) return cached;
  try {
    return await unscoped(async () => {
      const read = async () =>
        openSetting((await one<{ value: string | null }>('select value from platform_settings where key = ?', [SETTING_KEY]))?.value ?? null);
      let value = await read();
      if (!value) {
        // two first requests at once: the first insert wins and both read it back
        await run(
          `insert into platform_settings (key, label, value, is_secret, updated_at) values (?, ?, ?, 1, ?)
           on conflict (key) do nothing`,
          [SETTING_KEY, 'Signs the table QR links (generated once; changing it voids printed table QR codes)', sealSetting(randomBytes(32).toString('hex')), new Date().toISOString()]
        );
        value = await read();
      }
      if (value) cached = value;
      else if (!warned) {
        warned = true;
        console.error('[table-link] the table link secret cannot be read: table QR codes are unsigned until it is fixed');
      }
      return value;
    });
  } catch (error) {
    console.error('[table-link] secret unavailable', (error as Error).message);
    return null;
  }
}

function sign(value: string, branchId: string, label: string): string {
  return createHmac('sha256', value).update(`table:${branchId}:${label.trim()}`).digest('base64url').slice(0, KEY_LENGTH);
}

/** The key printed in a table's QR link. */
export async function tableKey(branchId: string, label: string): Promise<string> {
  const value = await secret();
  return value ? sign(value, branchId, label) : '';
}

/** Whether a key from a table link belongs to this branch and table. */
export async function tableKeyValid(branchId: string, label: string, key: string | null | undefined): Promise<boolean> {
  const given = String(key ?? '').trim();
  if (!label.trim() || given.length !== KEY_LENGTH) return false;
  const value = await secret();
  if (!value) return false;
  const expected = sign(value, branchId, label);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

/** The full link for a table's QR code. */
export async function tableLink(menuUrl: string, branchId: string, label: string): Promise<string> {
  const key = await tableKey(branchId, label);
  return `${menuUrl}?table=${encodeURIComponent(label)}${key ? `&k=${key}` : ''}`;
}
