import { canEncryptSettings, isEncrypted, isSecretSetting, openSetting, sealSetting } from '../secret-box';
import { all, newId, one, run, unscoped } from '../db';
import type { Merchant, PlatformLink, PlatformSetting } from '../types';
import { bool, ts } from './core';

/* ------------------------------------------------------- platform (owner) */

export async function listPlatformSettings(): Promise<PlatformSetting[]> {
  const rows = await all<PlatformSetting>('select * from platform_settings order by key asc');
  // secrets are stored encrypted; the admin screen masks them itself
  return rows.map((row) => ({ ...row, value: openSetting(row.value ?? null) }));
}

/*
 * Platform settings change rarely but are read on almost every page, so the whole
 * table is read at once and kept in memory for a short while. A save on this
 * instance clears it at once; other running instances pick it up within the TTL.
 */
// `next dev` reads fresh every time, so a value changed straight in the database shows at once
export const PLATFORM_SETTINGS_TTL_MS = process.env.NODE_ENV === 'production' ? 30_000 : 0;

/*
 * Kept on globalThis: Next loads this module more than once in one server (the
 * page renders and the server actions each get a copy), and a cache per copy let
 * a save in one copy leave the other serving old values for up to the TTL.
 */
type SettingsCache = { at: number; values: Promise<Map<string, string>> } | null;
const shared = globalThis as typeof globalThis & { __platformSettingsCache?: SettingsCache };

export function forgetPlatformSettings(): void {
  shared.__platformSettingsCache = null;
}

/** Every platform setting as key → stored value; empty values are left out. */
export async function platformSettingValues(): Promise<Map<string, string>> {
  const now = Date.now();
  const cached = shared.__platformSettingsCache;
  if (cached && now - cached.at < PLATFORM_SETTINGS_TTL_MS) {
    return cached.values;
  }
  const values = all<{ key: string; value: string | null; is_secret: number | null }>(
    'select key, value, is_secret from platform_settings'
  ).then((rows) => {
    encryptPlainSecrets(rows);
    const map = new Map<string, string>();
    for (const row of rows) {
      const value = openSetting(row.value ?? null);
      if (value !== null && value.trim() !== '') map.set(row.key, value);
    }
    return map;
  });
  shared.__platformSettingsCache = { at: now, values };
  // a failed read is not kept, so the next caller tries again
  values.catch(() => {
    if (shared.__platformSettingsCache?.values === values) shared.__platformSettingsCache = null;
  });
  return values;
}

/**
 * Secrets saved before encryption was set up (or before SETTINGS_ENCRYPTION_KEY
 * existed) are encrypted in place the first time they are read with a key. The
 * update only applies if the row still holds the same plain value.
 */
export function encryptPlainSecrets(rows: { key: string; value: string | null; is_secret: number | null }[]): void {
  if (!canEncryptSettings()) return;
  for (const row of rows) {
    const value = row.value ?? '';
    if (value === '' || isEncrypted(value) || !isSecretSetting(row.key, Number(row.is_secret) === 1)) continue;
    void unscoped(() =>
      run('update platform_settings set value = ? where key = ? and value = ?', [sealSetting(value), row.key, value])
    ).catch((error) => console.warn('[settings] could not encrypt', row.key, (error as Error).message));
  }
}

export async function getPlatformSetting(key: string): Promise<string | null> {
  return (await platformSettingValues()).get(key) ?? null;
}

export async function savePlatformSetting(input: {
  key: string;
  label: string | null;
  value: string | null;
  isSecret: boolean;
  userId: string;
}): Promise<void> {
  const existing = await one<{ key: string }>('select key from platform_settings where key = ?', [input.key]);
  if (input.value !== null && isSecretSetting(input.key, input.isSecret)) input = { ...input, value: sealSetting(input.value) };

  if (existing) {
    if (input.value === null) {
      await run('update platform_settings set label = ?, is_secret = ?, updated_by = ?, updated_at = ? where key = ?', [
        input.label,
        input.isSecret ? 1 : 0,
        input.userId,
        ts(),
        input.key,
      ]);
    } else {
      await run(
        'update platform_settings set label = ?, value = ?, is_secret = ?, updated_by = ?, updated_at = ? where key = ?',
        [input.label, input.value, input.isSecret ? 1 : 0, input.userId, ts(), input.key]
      );
    }
    forgetPlatformSettings();
    return;
  }

  await run(
    'insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values (?, ?, ?, ?, ?, ?)',
    [input.key, input.label, input.value, input.isSecret ? 1 : 0, input.userId, ts()]
  );
  forgetPlatformSettings();
}

/**
 * Writes one platform setting, always overwriting the stored value.
 * An empty value clears it, so readers fall back to their default.
 */
export async function setPlatformValue(input: {
  key: string;
  label: string;
  value: string | null;
  userId: string | null;
}): Promise<void> {
  const trimmed = input.value && input.value.trim() !== '' ? input.value.trim() : '';
  const stored = trimmed && isSecretSetting(input.key) ? sealSetting(trimmed) : trimmed;
  await run(
    `insert into platform_settings (key, label, value, is_secret, updated_by, updated_at)
     values (?, ?, ?, 0, ?, ?)
     on conflict(key) do update set label = excluded.label, value = excluded.value,
                                   updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    [input.key, input.label, stored, input.userId, ts()]
  );
  forgetPlatformSettings();
}

export async function deletePlatformSetting(key: string): Promise<void> {
  await run('delete from platform_settings where key = ?', [key]);
  forgetPlatformSettings();
}

export async function listPlatformLinks(): Promise<PlatformLink[]> {
  const rows = await all<Record<string, unknown>>(
    'select * from platform_links order by created_at desc'
  );
  return rows.map((row) => ({
    id: String(row.id),
    label: String(row.label),
    url: String(row.url),
    kind: row.kind as PlatformLink['kind'],
    is_active: bool(row.is_active),
    created_at: String(row.created_at),
  }));
}

export async function createPlatformLink(input: { label: string; url: string; kind: string }): Promise<void> {
  const time = ts();
  await run(
    'insert into platform_links (id, label, url, kind, is_active, created_at, updated_at) values (?, ?, ?, ?, 1, ?, ?)',
    [newId(), input.label, input.url, input.kind, time, time]
  );
}

export async function setPlatformLinkActive(id: string, active: boolean): Promise<void> {
  await run('update platform_links set is_active = ?, updated_at = ? where id = ?', [active ? 1 : 0, ts(), id]);
}

export async function deletePlatformLink(id: string): Promise<void> {
  await run('delete from platform_links where id = ?', [id]);
}

export interface MerchantOverview extends Merchant {
  staff_count: number;
  customer_count: number;
  card_count: number;
  branch_count: number;
  sub_plan_id: string | null;
  sub_status: string | null;
  sub_trial_ends_at: string | null;
  sub_period_end: string | null;
  owner_email: string | null;
  archived_at: string | null;
}

export async function listMerchantsOverview(): Promise<MerchantOverview[]> {
  return all<MerchantOverview>(
    `select m.*,
       (select count(*) from staff s where s.merchant_id = m.id) as staff_count,
       (select count(*) from customers c where c.merchant_id = m.id) as customer_count,
       (select count(*) from cards k where k.merchant_id = m.id) as card_count,
       (select count(*) from branches b where b.merchant_id = m.id and b.is_active = 1) as branch_count,
       sub.plan_id as sub_plan_id, sub.status as sub_status, sub.trial_ends_at as sub_trial_ends_at,
       sub.current_period_end as sub_period_end,
       (select s.email from staff s where s.merchant_id = m.id and s.role = 'owner' order by s.created_at asc limit 1) as owner_email
     from merchants m
     left join subscriptions sub on sub.merchant_id = m.id
     where m.slug is distinct from 'platform-console'
     order by m.created_at desc`
  );
}
