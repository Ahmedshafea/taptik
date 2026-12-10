import { all, newId, one, run } from '../db';
import { RepoError, ts } from './core';
import { deleteSessionsForUser } from './users';

/* ---------------------------------------------------- platform admins */

export interface PlatformAdminRow {
  staff_id: string;
  user_id: string | null;
  email: string;
  full_name: string | null;
  admin_role: 'full' | 'support';
  status: string;
  totp_enabled: boolean;
  invite_token: string;
  in_console: boolean;
}

export async function listPlatformAdmins(): Promise<PlatformAdminRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select s.id as staff_id, s.user_id, s.email, s.full_name, s.admin_role, s.status, s.invite_token,
            coalesce(u.totp_enabled, 0) as totp_enabled, (m.slug = 'platform-console') as in_console
       from staff s join merchants m on m.id = s.merchant_id left join users u on u.id = s.user_id
      where s.is_platform_admin = 1 order by s.created_at asc`
  );
  return rows.map((row) => ({
    staff_id: String(row.staff_id),
    user_id: (row.user_id as string) ?? null,
    email: String(row.email),
    full_name: (row.full_name as string) ?? null,
    admin_role: row.admin_role === 'support' ? 'support' : 'full',
    status: String(row.status),
    totp_enabled: Number(row.totp_enabled) === 1,
    invite_token: String(row.invite_token),
    in_console: row.in_console === true || Number(row.in_console) === 1,
  }));
}

/** The placeholder shop that platform-only accounts belong to; made once when missing. */
export async function platformConsoleId(): Promise<string> {
  const found = await one<{ id: string }>("select id from merchants where slug = 'platform-console'");
  if (found) return found.id;
  const id = newId();
  const time = ts();
  await run(
    `insert into merchants (id, name, slug, country, currency, email, timezone, onboarding_completed, created_at, updated_at)
     values (?, 'إدارة المنصة', 'platform-console', 'EG', 'EGP', null, 'Africa/Cairo', 1, ?, ?) on conflict do nothing`,
    [id, time, time]
  );
  return (await one<{ id: string }>("select id from merchants where slug = 'platform-console'"))?.id ?? id;
}

/** An invitation for a new platform admin; they choose their password from the link. */
export async function invitePlatformAdmin(input: { email: string; fullName: string | null; role: 'full' | 'support' }): Promise<string> {
  const consoleId = await platformConsoleId();
  const email = input.email.trim().toLowerCase();
  const existing = await one<{ id: string }>('select id from staff where lower(email) = ?', [email]);
  if (existing) throw new RepoError('admin_email_used');
  const token = newId();
  const time = ts();
  await run(
    `insert into staff (id, merchant_id, email, full_name, role, status, is_platform_admin, admin_role, invite_token, invited_at, created_at, updated_at)
     values (?, ?, ?, ?, 'manager', 'invited', 1, ?, ?, ?, ?, ?)`,
    [newId(), consoleId, email, input.fullName, input.role, token, time, time, time]
  );
  return token;
}

export async function updatePlatformAdmin(staffId: string, patch: { role?: 'full' | 'support'; status?: 'active' | 'disabled' }): Promise<void> {
  if (patch.role) await run('update staff set admin_role = ?, updated_at = ? where id = ? and is_platform_admin = 1', [patch.role, ts(), staffId]);
  if (patch.status) await run('update staff set status = ?, updated_at = ? where id = ? and is_platform_admin = 1', [patch.status, ts(), staffId]);
  if (patch.status === 'disabled') {
    const row = await one<{ user_id: string | null }>('select user_id from staff where id = ?', [staffId]);
    if (row?.user_id) await deleteSessionsForUser(row.user_id);
  }
}

/** Takes admin rights away: a console-only account is removed; a shop account keeps its shop. */
export async function removePlatformAdmin(staffId: string): Promise<void> {
  const row = await one<{ user_id: string | null; slug: string | null }>(
    'select s.user_id, m.slug from staff s join merchants m on m.id = s.merchant_id where s.id = ? and s.is_platform_admin = 1',
    [staffId]
  );
  if (!row) return;
  if (row.slug === 'platform-console') {
    await run('delete from staff where id = ?', [staffId]);
    if (row.user_id) await run('delete from users where id = ? and not exists (select 1 from staff where user_id = ?)', [row.user_id, row.user_id]);
  } else {
    await run("update staff set is_platform_admin = 0, admin_role = 'full', updated_at = ? where id = ?", [ts(), staffId]);
  }
  if (row.user_id) await deleteSessionsForUser(row.user_id);
}
