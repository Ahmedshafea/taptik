import { newId, one, run } from '../db';
import { ts } from './core';

/* -------------------------------------------------- two-step sign-in */

export async function getUserTotp(userId: string): Promise<{ secret: string | null; enabled: boolean; recovery: string | null } | null> {
  const row = await one<{ totp_secret: string | null; totp_enabled: number; totp_recovery: string | null }>(
    'select totp_secret, totp_enabled, totp_recovery from users where id = ?',
    [userId]
  );
  return row ? { secret: row.totp_secret, enabled: Number(row.totp_enabled) === 1, recovery: row.totp_recovery } : null;
}

/** A new secret while setting up; two-step stays off until a code from the app matches it. */
export async function setTotpPending(userId: string, secret: string): Promise<void> {
  await run('update users set totp_secret = ?, totp_enabled = 0, totp_recovery = null where id = ?', [secret, userId]);
}

export async function enableTotp(userId: string, recovery: string): Promise<void> {
  await run('update users set totp_enabled = 1, totp_recovery = ? where id = ?', [recovery, userId]);
}

export async function disableTotp(userId: string): Promise<void> {
  await run('update users set totp_enabled = 0, totp_secret = null, totp_recovery = null where id = ?', [userId]);
}

export async function setTotpRecovery(userId: string, recovery: string): Promise<void> {
  await run('update users set totp_recovery = ? where id = ?', [recovery, userId]);
}

export async function createLoginChallenge(userId: string, nextPath: string | null): Promise<string> {
  const id = newId() + newId().replace(/-/g, '');
  await run('delete from login_challenges where expires_at < ?', [ts()]);
  await run('insert into login_challenges (id, user_id, next_path, attempts, expires_at, created_at) values (?, ?, ?, 0, ?, ?)', [
    id,
    userId,
    nextPath,
    new Date(Date.now() + 10 * 60_000).toISOString(),
    ts(),
  ]);
  return id;
}

export async function getLoginChallenge(id: string): Promise<{ id: string; user_id: string; next_path: string | null; attempts: number } | null> {
  if (!id) return null;
  const row = await one<{ id: string; user_id: string; next_path: string | null; attempts: number; expires_at: string }>(
    'select * from login_challenges where id = ?',
    [id]
  );
  if (!row || row.expires_at < ts()) return null;
  return { ...row, attempts: Number(row.attempts) };
}

export async function bumpLoginChallenge(id: string): Promise<number> {
  await run('update login_challenges set attempts = attempts + 1 where id = ?', [id]);
  return Number((await one<{ attempts: number }>('select attempts from login_challenges where id = ?', [id]))?.attempts ?? 99);
}

export async function deleteLoginChallenge(id: string): Promise<void> {
  await run('delete from login_challenges where id = ?', [id]);
}
