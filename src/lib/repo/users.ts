import { createHash, randomBytes } from 'node:crypto';
import { all, newId, one, run } from '../db';
import type { Merchant, Staff, UserRecord } from '../types';
import { mapMerchant, mapStaff, ts } from './core';

/* ------------------------------------------------------------------ users */

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  return one<UserRecord>('select * from users where lower(email) = lower(?)', [email.trim()]);
}

/** The account opened with this Google id before, if any. */
export async function findUserByGoogleSub(sub: string): Promise<UserRecord | null> {
  return one<UserRecord>('select * from users where google_sub = ?', [sub]);
}

/** Links a Google id to an account (first Google sign-in of an existing account). */
export async function linkGoogleAccount(userId: string, sub: string): Promise<void> {
  await run('update users set google_sub = ? where id = ? and google_sub is null', [sub, userId]);
}

export async function createUser(email: string, passwordHash: string, fullName: string | null): Promise<string> {
  const id = newId();
  await run('insert into users (id, email, password_hash, full_name, created_at) values (?, ?, ?, ?, ?)', [
    id,
    email.trim().toLowerCase(),
    passwordHash,
    fullName,
    ts(),
  ]);
  return id;
}

export async function createSession(
  userId: string,
  days = 30,
  meta: { userAgent?: string | null; ip?: string | null } = {}
): Promise<string> {
  const token = newId() + newId().replace(/-/g, '');
  const expires = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  await run(
    'insert into sessions (id, user_id, expires_at, created_at, user_agent, ip, last_seen_at) values (?, ?, ?, ?, ?, ?, ?)',
    [sessionKey(token), userId, expires, ts(), meta.userAgent ?? null, meta.ip ?? null, ts()]
  );
  return token;
}

/*
 * The cookie holds a random token; the sessions table keeps only its SHA-256, so a
 * copy of the database (or a backup) cannot be used to sign in as anyone.
 * Every function here takes the raw token and hashes it itself.
 */
export function sessionKey(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function getSessionUser(token: string): Promise<UserRecord | null> {
  if (!token) return null;
  const key = sessionKey(token);
  const row = await one<UserRecord & { expires_at: string }>(
    `select u.*, s.expires_at from sessions s join users u on u.id = s.user_id where s.id = ?`,
    [key]
  );
  if (!row) return null;
  if (row.expires_at < ts()) {
    await run('delete from sessions where id = ?', [key]);
    return null;
  }
  return row;
}

/** The signed-in user as every request sees it: never the password hash or two-step secrets. */
export type SessionUser = Omit<UserRecord, 'password_hash'>;
export type SessionContext = { user: SessionUser; staff: Staff | null; merchant: Merchant | null };

/**
 * The signed-in user with their staff row and shop, in one query instead of three.
 * Staff and shop columns come back through row_to_json; the three tables hold only
 * text, integer and double columns, which read the same either way. The user comes
 * back with only the columns pages need, so no request carries the password hash
 * or the two-step secrets around (the password check reads the hash itself).
 */
export async function getSessionContext(token: string): Promise<SessionContext | null> {
  if (!token) return null;
  const key = sessionKey(token);
  const row = await one<{
    u: SessionUser;
    expires_at: string;
    st: Record<string, unknown> | null;
    m: Record<string, unknown> | null;
  }>(
    `select json_build_object('id', u.id, 'email', u.email, 'full_name', u.full_name, 'created_at', u.created_at, 'totp_enabled', u.totp_enabled) as u, s.expires_at, row_to_json(st) as st, row_to_json(m) as m
       from sessions s
       join users u on u.id = s.user_id
       left join staff st on st.user_id = u.id
       left join merchants m on m.id = st.merchant_id
      where s.id = ?`,
    [key]
  );
  if (!row) return null;
  if (row.expires_at < ts()) {
    await run('delete from sessions where id = ?', [key]);
    return null;
  }
  return {
    user: row.u,
    staff: row.st ? mapStaff(row.st) : null,
    merchant: row.m ? mapMerchant(row.m) : null,
  };
}

export async function deleteSession(token: string): Promise<void> {
  if (!token) return;
  await run('delete from sessions where id = ?', [sessionKey(token)]);
}

export type SessionRow = {
  id: string;
  created_at: string;
  expires_at: string;
  last_seen_at: string | null;
  user_agent: string | null;
  ip: string | null;
  current: boolean;
};

/** The signed-in user's own sessions, newest first, with the current one marked. */
export async function listSessions(userId: string, currentToken: string): Promise<SessionRow[]> {
  const rows = await all<Record<string, unknown>>(
    'select id, created_at, expires_at, last_seen_at, user_agent, ip from sessions where user_id = ? order by created_at desc',
    [userId]
  );
  return rows.map((row) => ({
    id: String(row.id),
    created_at: String(row.created_at),
    expires_at: String(row.expires_at),
    last_seen_at: (row.last_seen_at as string) ?? null,
    user_agent: (row.user_agent as string) ?? null,
    ip: (row.ip as string) ?? null,
    current: currentToken !== '' && String(row.id) === sessionKey(currentToken),
  }));
}

/** Ends one session, but only when it belongs to this user. */
export async function deleteSessionForUser(userId: string, id: string): Promise<void> {
  await run('delete from sessions where id = ? and user_id = ?', [id, userId]);
}

/** Signs the user out everywhere except the session doing the asking. */
export async function deleteOtherSessions(userId: string, keepToken: string): Promise<void> {
  await run('delete from sessions where user_id = ? and id <> ?', [userId, sessionKey(keepToken)]);
}

/** Used after a password change: every old session stops working. */
export async function deleteSessionsForUser(userId: string): Promise<void> {
  await run('delete from sessions where user_id = ?', [userId]);
}

/* ---------------------------------------------------- password reset tokens */

export const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

/** Creates a one-hour, single-use reset token and returns the raw value once. */
export async function createPasswordReset(userId: string): Promise<string> {
  const raw = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await run(
    'insert into password_resets (id, user_id, token_hash, expires_at, created_at) values (?, ?, ?, ?, ?)',
    [newId(), userId, hashToken(raw), expires, ts()]
  );
  return raw;
}

/** Consumes a token: returns the user id, or null when it is unknown, used or expired. */
export async function consumePasswordReset(rawToken: string): Promise<string | null> {
  const raw = (rawToken ?? '').trim();
  if (!/^[a-f0-9]{64}$/.test(raw)) return null;
  const row = await one<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
    'select id, user_id, expires_at, used_at from password_resets where token_hash = ?',
    [hashToken(raw)]
  );
  if (!row || row.used_at || row.expires_at < ts()) return null;
  await run('update password_resets set used_at = ? where id = ?', [ts(), row.id]);
  return row.user_id;
}

export async function setUserPassword(userId: string, passwordHash: string): Promise<void> {
  await run('update users set password_hash = ? where id = ?', [passwordHash, userId]);
}

/**
 * Daily clean-up (the expiry cron): ended sessions, used or expired password links,
 * and expired two-step challenges. A session is otherwise only removed when its own
 * token comes back, so a closed browser would leave it forever.
 */
export async function deleteExpiredAuthRows(): Promise<{ sessions: number; resets: number; challenges: number }> {
  const now = ts();
  const counted = async (sql: string, params: string[]) => Number((await one<{ n: number }>(sql, params))?.n ?? 0);
  const sessions = await counted('with gone as (delete from sessions where expires_at < ? returning 1) select count(*) as n from gone', [now]);
  const resets = await counted('with gone as (delete from password_resets where expires_at < ? or used_at is not null returning 1) select count(*) as n from gone', [now]);
  const challenges = await counted('with gone as (delete from login_challenges where expires_at < ? returning 1) select count(*) as n from gone', [now]);
  return { sessions, resets, challenges };
}

