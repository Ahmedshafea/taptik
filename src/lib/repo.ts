import { clampDays } from './billing/trial';
import { canEncryptSettings, isEncrypted, isSecretSetting, openSetting, sealSetting } from './secret-box';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { vercelBaseUrl } from '@/lib/app-url';
import { createHash, randomBytes } from 'node:crypto';
import { all, mutate, newId, nowIso, one, PUBLIC_MENU_TAG, run, selectAll, selectOne, unscoped, withTransaction, write, type Tx } from './db';
import type {
  Booking,
  BookingStatus,
  Branch,
  Card,
  Customer,
  MenuItem,
  MenuOptionGroup,
  MenuSection,
  Order,
  OrderItem,
  OrderMode,
  OrderStatus,
  MenuSectionWithItems,
  Merchant,
  PlatformLink,
  PlatformSetting,
  Program,
  ProgramReward,
  PublicMenu,
  Role,
  Staff,
  Subscription,
  Transaction,
  UserRecord,
} from './types';

/**
 * Data access layer.
 *
 * Tenant isolation is enforced HERE, in application code: every query that
 * touches merchant data filters on merchant_id, and the value always comes from
 * the signed-in staff row (never from a form field). The SQLite file has no RLS.
 */
export class RepoError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = 'RepoError';
  }
}

import { branchBlockReason, overLimit } from './billing/entitlements';
import { cleanMenuSlug, decodeSlug, isLegacySlug, isMenuSlug, joinPath, makeSlug } from './slug';
import { isValidPhone } from './phone';
import { isValidTimeZone, timeZoneForCountry } from './timezone';
import { parseSettings, type AppSettings } from './app-settings';
import { zonedDayStart } from './day';
import { releaseMedia } from './uploads';
import { isValidEmail, maskPhone, normalizeEmail } from './security';
import {
  BOOKING_STATUSES,
  bookingReference,
  DEFAULT_OPENING,
  freeSlots,
  isClock,
  isDayKey,
  MAX_BOOKINGS_PER_PHONE,
  shopNow,
  shiftDay,
  slotsForDay,
  type BookingLoad,
} from './bookings';

const ts = () => nowIso();
const bool = (value: unknown) => Number(value ?? 0) === 1;

/* ------------------------------------------------------------------ users */

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  return one<UserRecord>('select * from users where lower(email) = lower(?)', [email.trim()]);
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  return one<UserRecord>('select * from users where id = ?', [id]);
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

export type SessionContext = { user: UserRecord; staff: Staff | null; merchant: Merchant | null };

/**
 * The signed-in user with their staff row and shop, in one query instead of three.
 * Columns come back through row_to_json; the three tables hold only text, integer
 * and double columns, which read the same either way.
 */
export async function getSessionContext(token: string): Promise<SessionContext | null> {
  if (!token) return null;
  const key = sessionKey(token);
  const row = await one<{
    u: UserRecord;
    expires_at: string;
    st: Record<string, unknown> | null;
    m: Record<string, unknown> | null;
  }>(
    `select row_to_json(u) as u, s.expires_at, row_to_json(st) as st, row_to_json(m) as m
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

const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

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

/* ------------------------------------------------------- merchant + staff */

export async function getStaffByUserId(userId: string): Promise<Staff | null> {
  const row = await one<Record<string, unknown>>('select * from staff where user_id = ?', [userId]);
  return row ? mapStaff(row) : null;
}

export async function getMerchant(merchantId: string): Promise<Merchant | null> {
  const row = await one<Record<string, unknown>>('select * from merchants where id = ?', [merchantId]);
  return row ? mapMerchant(row) : null;
}

export async function createMerchantForUser(input: {
  userId: string;
  email: string;
  name: string;
  country: string;
  currency: string;
  fullName: string | null;
  /** The owner's mobile, so the platform can reach a shop before it is activated. */
  phone?: string | null;
  /** English menu link chosen at signup; also used for the loyalty join link. */
  slug?: string | null;
  /** The plan the owner picked at signup (an active plan id; anything else means 'menu'). */
  planId?: string | null;
  /** Free trial length set by the platform admin; 0 = no trial, the shop waits for activation. */
  trialDays?: number;
}): Promise<string> {
  const existing = await getStaffByUserId(input.userId);
  if (existing) throw new RepoError('already_has_merchant');

  const merchantId = newId();
  const staffId = newId();
  const subscriptionId = newId();
  const programId = newId();
  const time = ts();
  const trialDays = clampDays(input.trialDays);
  const trialEnds = trialDays > 0 ? new Date(Date.now() + trialDays * 86_400_000).toISOString() : null;

  // Platform admin comes from configuration only: PLATFORM_ADMIN_EMAIL or
  // `npm run admin:grant`. Being the first account to sign up grants nothing.
  const configuredAdmin = (process.env.PLATFORM_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const isPlatformAdmin =
    configuredAdmin.length > 0 && input.email.trim().toLowerCase() === configuredAdmin;

  const slug =
    input.name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\u0600-\u06FF-]/g, '') +
    '-' +
    merchantId.slice(0, 6);

  await write([
    {
      sql: `insert into merchants (id, name, slug, country, currency, phone, email, timezone, onboarding_completed,
                                   created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      params: [
        merchantId,
        input.name.trim(),
        slug,
        input.country.toUpperCase(),
        input.currency.toUpperCase(),
        input.phone?.trim() || null,
        input.email,
        timeZoneForCountry(input.country),
        time,
        time,
      ],
    },
    {
      sql: `insert into staff (id, merchant_id, user_id, email, full_name, phone, role, status, is_platform_admin,
                               invite_token, accepted_at, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, 'owner', 'active', ?, ?, ?, ?, ?)`,
      params: [
        staffId,
        merchantId,
        input.userId,
        input.email,
        input.fullName,
        input.phone?.trim() || null,
        isPlatformAdmin ? 1 : 0,
        newId(),
        time,
        time,
        time,
      ],
    },
    {
      // the plan the owner picked; a trial when the admin has one switched on,
      // otherwise the shop waits for the admin to activate it
      sql: `insert into subscriptions (id, merchant_id, plan_id, plan, status, price_per_month, currency, trial_ends_at,
                                      current_period_start, current_period_end, provider, created_at, updated_at)
            select ?, ?, p.id, p.id, ?, 0, ?, ?, ?, ?, 'manual', ?, ?
            from plans p
            where p.id = coalesce((select id from plans where id = ? and is_active = 1), 'menu')`,
      params: [
        subscriptionId,
        merchantId,
        trialEnds ? 'trialing' : 'pending',
        input.currency.toUpperCase(),
        trialEnds,
        time,
        trialEnds,
        time,
        time,
        input.planId ?? 'menu',
      ],
    },
    {
      sql: `insert into programs (id, merchant_id, name, slug, description, type, currency_per_point, points_per_currency,
                                  reward_title, reward_cost_points, created_at, updated_at)
            values (?, ?, ?, ?, ?, 'points', 1, 1, ?, 100, ?, ?)`,
      params: [
        programId,
        merchantId,
        'برنامج الولاء',
        input.slug || makeSlug('loyalty'),
        'نقطة واحدة لكل وحدة من العملة',
        'مكافأة',
        time,
        time,
      ],
    },
  ]);

  return merchantId;
}

export async function updateMerchant(
  merchantId: string,
  input: { name: string; country: string; currency: string; timezone?: string | null; phone?: string | null }
): Promise<void> {
  const current = await one<{ country: string | null; timezone: string | null }>(
    'select country, timezone from merchants where id = ?',
    [merchantId]
  );
  const oldDefault = timeZoneForCountry(current?.country ?? null);
  const keptTheDefault = !current?.timezone || current.timezone === oldDefault;
  const timezone =
    input.timezone && isValidTimeZone(input.timezone.trim())
      ? input.timezone.trim()
      : keptTheDefault && input.country !== current?.country
        ? timeZoneForCountry(input.country)
        : (current?.timezone ?? timeZoneForCountry(input.country));

  await run('update merchants set name = ?, country = ?, currency = ?, timezone = ?, phone = ?, updated_at = ? where id = ?', [
    input.name,
    input.country,
    input.currency,
    timezone,
    input.phone?.trim() || null,
    ts(),
    merchantId,
  ]);
}

export async function completeOnboarding(merchantId: string): Promise<void> {
  await run('update merchants set onboarding_completed = 1, updated_at = ? where id = ?', [ts(), merchantId]);
}

export async function listStaff(merchantId: string): Promise<(Staff & { branch_name: string | null })[]> {
  const rows = await all<Record<string, unknown>>(
    `select s.*, b.name as branch_name
     from staff s left join branches b on b.id = s.branch_id and b.merchant_id = s.merchant_id
     where s.merchant_id = ?
     order by s.created_at asc`,
    [merchantId]
  );
  return rows.map((row) => ({ ...mapStaff(row), branch_name: (row.branch_name as string) ?? null }));
}

export async function findStaffByEmail(merchantId: string, email: string): Promise<Staff | null> {
  const row = await one<Record<string, unknown>>(
    'select * from staff where merchant_id = ? and lower(email) = lower(?)',
    [merchantId, email.trim()]
  );
  return row ? mapStaff(row) : null;
}

export async function createInvite(input: {
  merchantId: string;
  email: string;
  fullName: string | null;
  role: Role;
  branchId: string | null;
}): Promise<{ id: string; token: string }> {
  if (await overLimit(input.merchantId, 'staff')) throw new RepoError('plan_staff_limit');
  const id = newId();
  const token = newId();
  const time = ts();

  await run(
    `insert into staff (id, merchant_id, email, full_name, role, branch_id, status, invite_token, invited_at, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, 'invited', ?, ?, ?, ?)`,
    [
      id,
      input.merchantId,
      input.email.trim().toLowerCase(),
      input.fullName,
      input.role,
      input.role === 'cashier' ? input.branchId : null,
      token,
      time,
      time,
      time,
    ]
  );

  return { id, token };
}

export async function updateStaffRole(merchantId: string, staffId: string, role: Role): Promise<void> {
  await run('update staff set role = ?, updated_at = ? where id = ? and merchant_id = ?', [
    role,
    ts(),
    staffId,
    merchantId,
  ]);
}

export async function setStaffStatus(merchantId: string, staffId: string, status: 'active' | 'disabled') {
  await run('update staff set status = ?, updated_at = ? where id = ? and merchant_id = ?', [
    status,
    ts(),
    staffId,
    merchantId,
  ]);
}

export async function deleteStaff(merchantId: string, staffId: string): Promise<void> {
  await run('delete from staff where id = ? and merchant_id = ?', [staffId, merchantId]);
}

/** Days an invite link stays valid. */
export const INVITE_DAYS = 7;

export async function rotateInviteToken(merchantId: string, staffId: string): Promise<void> {
  await run("update staff set invite_token = ?, invited_at = ?, updated_at = ? where id = ? and merchant_id = ? and status = 'invited'", [
    newId(),
    ts(),
    ts(),
    staffId,
    merchantId,
  ]);
}

export async function getInviteByToken(token: string): Promise<(Staff & { merchant_name: string }) | null> {
  const row = await one<Record<string, unknown>>(
    `select s.*, m.name as merchant_name
     from staff s join merchants m on m.id = s.merchant_id
     where s.invite_token = ?`,
    [token]
  );
  if (!row) return null;
  // an invite link works for 7 days; the staff page can make a fresh one
  if (row.status === 'invited' && Date.parse(String(row.invited_at)) < Date.now() - INVITE_DAYS * 86_400_000) return null;
  return { ...mapStaff(row), merchant_name: String(row.merchant_name) };
}

export async function acceptInvite(token: string, userId: string, userEmail: string, fullName: string | null) {
  const invite = await getInviteByToken(token);
  if (!invite) throw new RepoError('invite_not_found');
  if (invite.status !== 'invited') throw new RepoError('invite_already_used');
  if (invite.email.toLowerCase() !== userEmail.toLowerCase()) throw new RepoError('invite_email_mismatch');

  const other = await getStaffByUserId(userId);
  if (other && other.id !== invite.id) throw new RepoError('already_in_another_merchant');

  await run(
    "update staff set user_id = ?, status = 'active', accepted_at = ?, full_name = coalesce(?, full_name), updated_at = ? where id = ?",
    [userId, ts(), fullName, ts(), invite.id]
  );

  return invite.merchant_id;
}

/* --------------------------------------------------------------- branches */

export async function listBranches(merchantId: string): Promise<Branch[]> {
  const rows = await all<Record<string, unknown>>(
    'select * from branches where merchant_id = ? order by created_at asc',
    [merchantId]
  );
  return rows.map(mapBranch);
}

/**
 * A new branch's menu link in English letters (it goes on printed QR cards):
 * from the branch code or name when they are English, else from the shop's
 * first menu link, plus a short random tail. Never Arabic.
 */
async function newBranchMenuSlug(merchantId: string, input: { name: string; code: string | null }): Promise<string> {
  const first = await one<{ menu_slug: string | null }>(
    'select menu_slug from branches where merchant_id = ? and menu_slug is not null order by created_at asc limit 1',
    [merchantId]
  );
  const base = (cleanMenuSlug(input.code ?? '') || cleanMenuSlug(input.name) || first?.menu_slug || 'menu').slice(0, 30).replace(/-+$/, '');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `${base}-${randomBytes(2).toString('hex')}`;
    // links are unique across every shop
    const taken = await unscoped(() => one<{ id: string }>('select id from branches where menu_slug = ?', [candidate]));
    if (!taken && isMenuSlug(candidate)) return candidate;
  }
  return `menu-${randomBytes(4).toString('hex')}`;
}

export async function createBranch(
  merchantId: string,
  input: { name: string; code: string | null; city: string | null; address: string | null; phone: string | null }
): Promise<void> {
  // plan limit, checked here in the data layer next to the merchant_id
  const blocked = await branchBlockReason(merchantId);
  if (blocked) throw new RepoError(blocked);
  const time = ts();
  await run(
    `insert into branches (id, merchant_id, name, code, menu_slug, city, address, phone, is_active, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [newId(), merchantId, input.name, input.code, await newBranchMenuSlug(merchantId, input), input.city, input.address, input.phone, time, time]
  );
}

/** The details an owner fixes himself: the name on the QR card, the city, the phone, the address. */
export async function updateBranch(
  merchantId: string,
  branchId: string,
  input: { name: string; city: string | null; address: string | null; phone: string | null }
): Promise<void> {
  await run(
    'update branches set name = ?, city = ?, address = ?, phone = ?, updated_at = ? where id = ? and merchant_id = ?',
    [input.name, input.city, input.address, input.phone, ts(), branchId, merchantId]
  );
}

/**
 * Every order, table QR and menu link belongs to a branch, so a merchant always
 * needs one. Owners with a single place never see the word "branch" at signup:
 * the first one is made for them, named after the place. Safe to call twice.
 */
export async function ensureDefaultBranch(merchantId: string, slug?: string | null): Promise<void> {
  const existing = await one<{ id: string }>('select id from branches where merchant_id = ? limit 1', [merchantId]);
  if (existing) return;
  const merchant = await one<{ name: string; phone: string | null }>(
    'select name, phone from merchants where id = ?',
    [merchantId]
  );
  if (!merchant) return;
  const time = ts();
  await run(
    `insert into branches (id, merchant_id, name, code, menu_slug, city, address, phone, is_active, created_at, updated_at)
     values (?, ?, ?, null, ?, null, null, ?, 1, ?, ?)`,
    [newId(), merchantId, merchant.name, slug || makeSlug('menu'), merchant.phone, time, time]
  );
}

/** A menu link is free when no branch menu and no loyalty program uses it. */
export async function isMenuSlugFree(slug: string, exceptBranchId?: string, exceptMerchantId?: string): Promise<boolean> {
  // links are unique across every shop, so this looks outside the shop scope
  return unscoped(async () => {
    const branch = await one<{ id: string }>('select id from branches where menu_slug = ? and id <> ?', [slug, exceptBranchId ?? '']);
    if (branch) return false;
    const program = await one<{ id: string }>('select id from programs where slug = ? and merchant_id <> ?', [
      slug,
      exceptMerchantId ?? '',
    ]);
    return !program;
  });
}

/**
 * Changes a branch's menu link. Old Arabic program links of the same shop are
 * moved to the new English one too, so the join link reads well as well.
 */
export async function setBranchMenuSlug(merchantId: string, branchId: string, slug: string): Promise<void> {
  await run('update branches set menu_slug = ?, updated_at = ? where id = ? and merchant_id = ?', [slug, ts(), branchId, merchantId]);
  const programs = await all<{ id: string; slug: string | null }>('select id, slug from programs where merchant_id = ?', [merchantId]);
  for (const program of programs) {
    if (!isLegacySlug(program.slug)) continue;
    const wanted = programs.length === 1 ? slug : `${slug}-${program.id.slice(0, 4)}`;
    const taken = await unscoped(() =>
      one<{ id: string }>('select id from programs where slug = ? and id <> ?', [wanted, program.id])
    );
    if (!taken) await run('update programs set slug = ?, updated_at = ? where id = ?', [wanted, ts(), program.id]);
  }
}

export async function setBranchActive(merchantId: string, branchId: string, active: boolean): Promise<void> {
  if (active) {
    const blocked = await branchBlockReason(merchantId);
    if (blocked) throw new RepoError(blocked);
  }
  await run('update branches set is_active = ?, updated_at = ? where id = ? and merchant_id = ?', [
    active ? 1 : 0,
    ts(),
    branchId,
    merchantId,
  ]);
}

export async function deleteBranch(merchantId: string, branchId: string): Promise<void> {
  await run('delete from branches where id = ? and merchant_id = ?', [branchId, merchantId]);
}

/* ------------------------------------------------- programs + subscription */

export async function getActiveProgram(merchantId: string): Promise<Program | null> {
  const row = await one<Record<string, unknown>>(
    'select * from programs where merchant_id = ? and is_active = 1 order by created_at asc limit 1',
    [merchantId]
  );
  return row ? mapProgram(row) : null;
}

export async function getSubscription(merchantId: string): Promise<Subscription | null> {
  return one<Subscription>('select * from subscriptions where merchant_id = ?', [merchantId]);
}

/* -------------------------------------------------------------- customers */

export interface CustomerListCard extends Card {
  program_type: 'points' | 'stamps' | 'cashback';
  stamps_required: number | null;
}

export async function listCustomers(
  merchantId: string,
  term: string
): Promise<(Customer & { cards: CustomerListCard[] })[]> {
  const like = `%${term.trim()}%`;
  const rows = await all<Record<string, unknown>>(
    `select * from customers
     where merchant_id = ?
       and (? = '' or full_name ilike ? or phone ilike ?)
     order by created_at desc
     limit 200`,
    [merchantId, term.trim(), like, like]
  );

  const customers = rows.map(mapCustomer);
  if (customers.length === 0) return [];

  const cards = await all<Record<string, unknown>>(
    `select c.*, p.type as program_type, p.stamps_required as stamps_required
     from cards c left join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
     where c.merchant_id = ? and c.customer_id in (${customers.map(() => '?').join(', ')})
     order by c.created_at asc`,
    [merchantId, ...customers.map((customer) => customer.id)]
  );

  return customers.map((customer) => ({
    ...customer,
    cards: cards
      .filter((card) => card.customer_id === customer.id)
      .map((card) => ({
        ...mapCard(card),
        program_type: (card.program_type as CustomerListCard['program_type']) ?? 'points',
        stamps_required:
          card.stamps_required === null || card.stamps_required === undefined ? null : Number(card.stamps_required),
      })),
  }));
}

export async function findCustomerByPhone(merchantId: string, phone: string): Promise<Customer | null> {
  const row = await one<Record<string, unknown>>('select * from customers where merchant_id = ? and phone = ?', [
    merchantId,
    phone.trim(),
  ]);
  return row ? mapCustomer(row) : null;
}

export async function createCustomer(
  merchantId: string,
  input: { fullName: string; phone: string }
): Promise<Customer> {
  // the same rule the join page shows as its example, so the two never disagree
  const shop = await one<{ country: string | null }>('select country from merchants where id = ?', [merchantId]);
  if (!isValidPhone(shop?.country ?? null, input.phone)) throw new RepoError('phone_invalid');

  const existing = await findCustomerByPhone(merchantId, input.phone);
  if (existing) throw new RepoError('customer_exists');
  if (await overLimit(merchantId, 'customers')) throw new RepoError('plan_customer_limit');

  const id = newId();
  const time = ts();
  await run(
    `insert into customers (id, merchant_id, full_name, phone, total_visits, total_spent, created_at, updated_at)
     values (?, ?, ?, ?, 0, 0, ?, ?)`,
    [id, merchantId, input.fullName.trim(), input.phone.trim(), time, time]
  );

  const created = await one<Record<string, unknown>>('select * from customers where id = ? and merchant_id = ?', [
    id,
    merchantId,
  ]);
  return mapCustomer(created as Record<string, unknown>);
}

/* ------------------------------------------------------------ cards + ledger */

export interface CustomerCard extends Card {
  program_name: string | null;
  program_type: 'points' | 'stamps' | 'cashback';
  stamps_required: number | null;
  reward_title: string | null;
  reward_cost_points: number;
  min_minutes_between_stamps: number;
  invoice_required: boolean;
  max_invoice_amount: number | null;
}

export async function listCustomerCards(merchantId: string, customerId: string): Promise<CustomerCard[]> {
  const rows = await all<Record<string, unknown>>(
    `select c.*, p.name as program_name, p.type as program_type, p.stamps_required as stamps_required,
            p.reward_title as reward_title, p.reward_cost_points as reward_cost_points,
            p.min_minutes_between_stamps as min_minutes_between_stamps,
            p.invoice_required as invoice_required, p.max_invoice_amount as max_invoice_amount
     from cards c left join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
     where c.merchant_id = ? and c.customer_id = ?
     order by c.created_at asc`,
    [merchantId, customerId]
  );

  return rows.map((row) => ({
    ...mapCard(row),
    program_name: (row.program_name as string) ?? null,
    program_type: (row.program_type as CustomerCard['program_type']) ?? 'points',
    stamps_required: row.stamps_required === null || row.stamps_required === undefined ? null : Number(row.stamps_required),
    reward_title: (row.reward_title as string) ?? null,
    reward_cost_points: Number(row.reward_cost_points ?? 0),
    min_minutes_between_stamps: Number(row.min_minutes_between_stamps ?? 30),
    invoice_required: bool(row.invoice_required),
    max_invoice_amount: row.max_invoice_amount === null || row.max_invoice_amount === undefined ? null : Number(row.max_invoice_amount),
  }));
}

function randomCardCode(): string {
  return randomBytes(24).toString('hex');
}

function randomCardNumber(): string {
  // 12 hex characters (48 bits): collisions stay negligible across all shops.
  // Older cards keep their short numbers.
  return `LY-${randomBytes(6).toString('hex').toUpperCase()}`;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

/**
 * Inserts a card and its wallet-queue row inside the caller's transaction.
 * A card-number clash is retried with a new number (never seen in practice).
 */
async function insertCardTx(tx: Tx, merchantId: string, customerId: string, programId: string, time: string): Promise<string> {
  const id = newId();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inserted = await selectOne<{ id: string }>(
      tx,
      `insert into cards (id, merchant_id, customer_id, program_id, card_number, card_code, welcome_granted,
                          points, stamps, balance, status, issued_at, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 'active', ?, ?, ?)
       on conflict (card_number) do nothing
       returning id`,
      [id, merchantId, customerId, programId, randomCardNumber(), randomCardCode(), time, time, time]
    );
    if (inserted) {
      // a new card is a wallet pass to create; the queue drains after the response
      // and a failure there is never shown to the person issuing the card
      await mutate(
        tx,
        `insert into wallet_sync_queue (id, merchant_id, card_id, platform, reason, status, created_at, updated_at)
         values (?, ?, ?, 'google', 'issue', 'queued', ?, ?)`,
        [newId(), merchantId, id, time, time]
      );
      return id;
    }
  }
  throw new Error('Could not pick a free card number.');
}

export async function createCard(merchantId: string, customerId: string, programId?: string): Promise<Card> {
  const program = programId ? await getProgramById(merchantId, programId) : await getActiveProgram(merchantId);
  if (!program) throw new RepoError('no_program');

  const customer = await one<Record<string, unknown>>('select id from customers where id = ? and merchant_id = ?', [
    customerId,
    merchantId,
  ]);
  if (!customer) throw new RepoError('customer_not_found');

  const already = await one<{ id: string }>(
    'select id from cards where merchant_id = ? and customer_id = ? and program_id = ?',
    [merchantId, customerId, program.id]
  );
  if (already) throw new RepoError('card_exists');

  let id: string;
  try {
    id = await withTransaction((tx) => insertCardTx(tx, merchantId, customerId, program.id, ts()));
  } catch (error) {
    // two clicks at once: the second one meets the one-card-per-program rule
    if (isUniqueViolation(error)) throw new RepoError('card_exists');
    throw error;
  }

  const created = await one<Record<string, unknown>>('select * from cards where id = ? and merchant_id = ?', [id, merchantId]);
  return mapCard(created as Record<string, unknown>);
}

async function loadCard(merchantId: string, cardId: string): Promise<Card> {
  const row = await one<Record<string, unknown>>('select * from cards where id = ? and merchant_id = ?', [
    cardId,
    merchantId,
  ]);
  if (!row) throw new RepoError('card_not_found');
  const card = mapCard(row);
  if (card.status !== 'active') throw new RepoError('card_not_active');
  return card;
}

export interface EarnResult {
  points: number;
  stamps: number;
  welcomePoints: number;
  cardPoints: number;
  cardStamps: number;
  rewardReady: boolean;
  programType: 'points' | 'stamps' | 'cashback';
}

/** Largest manual points change in one go. */
export const MAX_POINTS_ADJUSTMENT = 10_000;

export async function adjustPoints(input: {
  merchantId: string;
  cardId: string;
  points: number;
  staffId: string | null;
  note: string | null;
  branchId?: string | null;
}): Promise<void> {
  // whole points only, and a sane amount per adjustment
  if (!Number.isInteger(input.points) || input.points === 0) throw new RepoError('points_required');
  if (Math.abs(input.points) > MAX_POINTS_ADJUSTMENT) throw new RepoError('points_too_many');
  await withTransaction(async (tx) => {
    // a branch from the form is kept only if it belongs to this shop
    const branch = input.branchId
      ? await selectOne<{ id: string }>(tx, 'select id from branches where id = ? and merchant_id = ?', [input.branchId, input.merchantId])
      : null;
    // the row stays locked until commit, so two adjustments can't both pass the check on the same balance
    const row = await selectOne<Record<string, unknown>>(tx, 'select * from cards where id = ? and merchant_id = ? for update', [
      input.cardId,
      input.merchantId,
    ]);
    if (!row) throw new RepoError('card_not_found');
    const card = mapCard(row);
    if (card.status !== 'active') throw new RepoError('card_not_active');
    if (card.points + input.points < 0) throw new RepoError('points_below_zero');

    const time = ts();
    await mutate(
      tx,
      `insert into transactions (id, merchant_id, card_id, branch_id, staff_id, type, amount, points, stamps,
                                 note, created_at, points_after, stamps_after)
       values (?, ?, ?, ?, ?, 'adjust', 0, ?, 0, ?, ?, ?, ?)`,
      [newId(), input.merchantId, card.id, branch?.id ?? null, input.staffId, input.points, input.note, time,
        card.points + input.points, card.stamps]
    );
    await mutate(tx, 'update cards set points = points + ?, updated_at = ? where id = ? and merchant_id = ?', [
      input.points,
      time,
      card.id,
      input.merchantId,
    ]);
  });
}

export async function listCardTransactions(
  merchantId: string,
  cardIds: string[],
  limit = 6
): Promise<Transaction[]> {
  if (cardIds.length === 0) return [];
  const placeholders = cardIds.map(() => '?').join(', ');
  return all<Transaction>(
    `select * from transactions
     where merchant_id = ? and card_id in (${placeholders})
     order by created_at desc
     limit ${Number(limit)}`,
    [merchantId, ...cardIds]
  );
}

export interface TransactionRow extends Transaction {
  customer_name: string | null;
  card_number: string | null;
  program_type: 'points' | 'stamps' | 'cashback' | null;
}

export async function listTransactions(merchantId: string, limit = 8): Promise<TransactionRow[]> {
  return all<TransactionRow>(
    `select t.*, cu.full_name as customer_name, c.card_number as card_number, p.type as program_type
     from transactions t
     join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
     join customers cu on cu.id = c.customer_id and cu.merchant_id = t.merchant_id
     left join programs p on p.id = c.program_id and p.merchant_id = t.merchant_id
     where t.merchant_id = ?
     order by t.created_at desc
     limit ${Number(limit)}`,
    [merchantId]
  );
}

export async function dashboardStats(merchantId: string) {
  // "today" is the shop's own day, not the server's
  const dayStart = await startOfLocalDay(merchantId);

  const row = await one<Record<string, number>>(
    `select
       (select count(*) from branches where merchant_id = ? and is_active = 1) as branches,
       (select count(*) from staff where merchant_id = ? and status = 'active') as staff,
       (select count(*) from customers where merchant_id = ?) as customers,
       (select count(*) from cards where merchant_id = ? and status = 'active') as cards,
       (select coalesce(sum(points), 0) from transactions
         where merchant_id = ? and created_at >= ? and type = 'earn' and points > 0) as points_today`,
    [merchantId, merchantId, merchantId, merchantId, merchantId, dayStart]
  );

  return {
    branches: Number(row?.branches ?? 0),
    staff: Number(row?.staff ?? 0),
    customers: Number(row?.customers ?? 0),
    cards: Number(row?.cards ?? 0),
    pointsToday: Number(row?.points_today ?? 0),
  };
}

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
const PLATFORM_SETTINGS_TTL_MS = process.env.NODE_ENV === 'production' ? 30_000 : 0;
let platformSettingsCache: { at: number; values: Promise<Map<string, string>> } | null = null;

export function forgetPlatformSettings(): void {
  platformSettingsCache = null;
}

/** Every platform setting as key → stored value; empty values are left out. */
export async function platformSettingValues(): Promise<Map<string, string>> {
  const now = Date.now();
  if (platformSettingsCache && now - platformSettingsCache.at < PLATFORM_SETTINGS_TTL_MS) {
    return platformSettingsCache.values;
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
  platformSettingsCache = { at: now, values };
  // a failed read is not kept, so the next caller tries again
  values.catch(() => {
    if (platformSettingsCache?.values === values) platformSettingsCache = null;
  });
  return values;
}

/**
 * Secrets saved before encryption was set up (or before SETTINGS_ENCRYPTION_KEY
 * existed) are encrypted in place the first time they are read with a key. The
 * update only applies if the row still holds the same plain value.
 */
function encryptPlainSecrets(rows: { key: string; value: string | null; is_secret: number | null }[]): void {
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

/* ------------------------------------------------------ program editor */

export interface ProgramInput {
  name: string;
  type: 'stamps' | 'points';
  rewardTitle: string | null;
  rewardDescription: string | null;
  stampsRequired: number | null;
  currencyPerPoint: number;
  rewardCostPoints: number;
  terms: string | null;
  backgroundColor: string;
  textColor: string;
  minMinutesBetweenStamps: number;
  maxInvoiceAmount: number | null;
  invoiceRequired: boolean;
  welcomePoints: number;
  joinEnabled: boolean;
  isActive: boolean;
}

export interface ProgramWithStats extends Program {
  cards_count: number;
  rewards: ProgramReward[];
}

export async function listPrograms(merchantId: string): Promise<ProgramWithStats[]> {
  const rows = await all<Record<string, unknown>>(
    `select p.*, (select count(*) from cards c where c.program_id = p.id and c.merchant_id = p.merchant_id) as cards_count
     from programs p
     where p.merchant_id = ?
     order by p.created_at asc`,
    [merchantId]
  );

  const rewards = await all<Record<string, unknown>>(
    'select * from program_rewards where merchant_id = ? order by sort_order asc, cost_points asc',
    [merchantId]
  );

  return rows.map((row) => {
    const program = mapProgram(row);
    return {
      ...program,
      cards_count: Number(row.cards_count ?? 0),
      rewards: rewards.filter((reward) => reward.program_id === program.id).map(mapReward),
    };
  });
}

export async function getProgramById(merchantId: string, programId: string): Promise<Program | null> {
  const row = await one<Record<string, unknown>>('select * from programs where id = ? and merchant_id = ?', [
    programId,
    merchantId,
  ]);
  return row ? mapProgram(row) : null;
}

export async function createProgram(
  merchantId: string,
  input: { name: string; type: 'stamps' | 'points' }
): Promise<string> {
  const id = newId();
  const time = ts();
  const slug = makeSlug(input.name);

  await run(
    `insert into programs (id, merchant_id, name, slug, description, type, currency_per_point, points_per_currency, stamps_required,
                           reward_title, reward_cost_points, logo_url, background_color, text_color, terms,
                           min_minutes_between_stamps, max_invoice_amount, invoice_required, welcome_points,
                           join_enabled, is_active, created_at, updated_at)
     values (?, ?, ?, ?, null, ?, 1, 1, ?, ?, 0, null, '#0f172a', '#ffffff', null, 30, null, 0, 0, 1, 1, ?, ?)`,
    [
      id,
      merchantId,
      input.name.trim(),
      slug,
      input.type,
      input.type === 'stamps' ? 8 : null,
      input.type === 'stamps' ? 'المكافأة' : null,
      time,
      time,
    ]
  );

  return id;
}

export async function updateProgram(merchantId: string, programId: string, input: ProgramInput): Promise<void> {
  await run(
    `update programs set name = ?, type = ?, reward_title = ?, reward_description = ?, stamps_required = ?,
                         currency_per_point = ?, points_per_currency = ?, reward_cost_points = ?, terms = ?,
                         background_color = ?, text_color = ?, min_minutes_between_stamps = ?, max_invoice_amount = ?,
                         invoice_required = ?, welcome_points = ?, join_enabled = ?, is_active = ?, updated_at = ?
     where id = ? and merchant_id = ?`,
    [
      input.name,
      input.type,
      input.rewardTitle,
      input.rewardDescription,
      input.stampsRequired,
      input.currencyPerPoint,
      input.currencyPerPoint > 0 ? 1 / input.currencyPerPoint : 1,
      input.rewardCostPoints,
      input.terms,
      input.backgroundColor,
      input.textColor,
      input.minMinutesBetweenStamps,
      input.maxInvoiceAmount,
      input.invoiceRequired ? 1 : 0,
      input.welcomePoints,
      input.joinEnabled ? 1 : 0,
      input.isActive ? 1 : 0,
      ts(),
      programId,
      merchantId,
    ]
  );
}

export async function setProgramLogo(merchantId: string, programId: string, logoUrl: string | null): Promise<void> {
  const old = await one<{ logo_url: string | null }>('select logo_url from programs where id = ? and merchant_id = ?', [programId, merchantId]);
  await run('update programs set logo_url = ?, updated_at = ? where id = ? and merchant_id = ?', [
    logoUrl,
    ts(),
    programId,
    merchantId,
  ]);
  if (old?.logo_url && old.logo_url !== logoUrl) await releaseMedia(old.logo_url);
}

export async function deleteProgram(merchantId: string, programId: string): Promise<void> {
  const cards = await one<{ total: number }>(
    'select count(*) as total from cards where merchant_id = ? and program_id = ?',
    [merchantId, programId]
  );
  if (Number(cards?.total ?? 0) > 0) throw new RepoError('program_has_cards');

  const old = await one<{ logo_url: string | null }>('select logo_url from programs where id = ? and merchant_id = ?', [programId, merchantId]);
  await write([
    { sql: 'delete from program_rewards where program_id = ? and merchant_id = ?', params: [programId, merchantId] },
    { sql: 'delete from programs where id = ? and merchant_id = ?', params: [programId, merchantId] },
  ]);
  await releaseMedia(old?.logo_url);
}

export async function listProgramRewards(merchantId: string, programId: string): Promise<ProgramReward[]> {
  const rows = await all<Record<string, unknown>>(
    'select * from program_rewards where merchant_id = ? and program_id = ? order by sort_order asc, cost_points asc',
    [merchantId, programId]
  );
  return rows.map(mapReward);
}

export async function replaceProgramRewards(
  merchantId: string,
  programId: string,
  rows: { title: string; cost: number; description?: string | null }[]
): Promise<void> {
  const statements: { sql: string; params: (string | number | null)[] }[] = [
    { sql: 'delete from program_rewards where merchant_id = ? and program_id = ?', params: [merchantId, programId] },
  ];

  rows.forEach((row, index) => {
    const time = ts();
    statements.push({
      sql: `insert into program_rewards (id, merchant_id, program_id, title, cost_points, description, sort_order, is_active, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      params: [newId(), merchantId, programId, row.title, row.cost, row.description ?? null, index, time, time],
    });
  });

  await write(statements);
}

/* ------------------------------------------- public join page + web card */

export interface PublicProgram {
  program: Program;
  merchant: Merchant;
  rewards: ProgramReward[];
}

export async function getPublicProgram(slug: string): Promise<PublicProgram | null> {
  const row = await one<Record<string, unknown>>(
    `select p.*, m.name as merchant_name, m.slug as merchant_slug, m.country as merchant_country,
            m.currency as merchant_currency, m.phone as merchant_phone, m.email as merchant_email,
            m.logo_url as merchant_logo_url, m.timezone as merchant_timezone, m.default_locale as merchant_locale,
            m.onboarding_completed as merchant_onboarding, m.created_at as merchant_created_at,
            m.updated_at as merchant_updated_at
     from programs p join merchants m on m.id = p.merchant_id
     where p.slug = ?`,
    [decodeSlug(slug)]
  );
  if (!row) return null;

  const program = mapProgram(row);
  const merchant = mapMerchant({
    id: program.merchant_id,
    name: row.merchant_name,
    slug: row.merchant_slug,
    country: row.merchant_country,
    currency: row.merchant_currency,
    phone: row.merchant_phone,
    email: row.merchant_email,
    logo_url: row.merchant_logo_url,
    timezone: row.merchant_timezone,
    default_locale: row.merchant_locale,
    onboarding_completed: row.merchant_onboarding,
    created_at: row.merchant_created_at,
    updated_at: row.merchant_updated_at,
  });

  const rewards = await listProgramRewards(program.merchant_id, program.id);
  return { program, merchant, rewards };
}

export interface PublicCard {
  card: Card;
  customer: Customer;
  program: Program;
  merchant: Merchant;
  rewards: ProgramReward[];
}

/** The card code is the secret: long, random and never derived from anything. */
export async function getCardByCode(code: string): Promise<PublicCard | null> {
  const clean = (code ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(clean)) return null;

  const row = await one<Record<string, unknown>>('select * from cards where lower(card_code) = ?', [clean]);
  if (!row) return null;
  const card = mapCard(row);

  const customerRow = await one<Record<string, unknown>>(
    'select * from customers where id = ? and merchant_id = ?',
    [card.customer_id, card.merchant_id]
  );
  if (!customerRow) return null;

  const programRow = await one<Record<string, unknown>>(
    'select * from programs where id = ? and merchant_id = ?',
    [card.program_id, card.merchant_id]
  );
  if (!programRow) return null;

  const merchant = await getMerchant(card.merchant_id);
  if (!merchant) return null;

  return {
    card,
    customer: mapCustomer(customerRow),
    program: mapProgram(programRow),
    merchant,
    rewards: await listProgramRewards(card.merchant_id, card.program_id),
  };
}

/**
 * Finds the customer from what the cashier typed or scanned: the card number
 * printed on the card (LY-85F71B4E1FF1, with or without the dash or "LY",
 * any letter case) or the long code inside the QR.
 */
export async function findCustomerByCardCode(merchantId: string, code: string): Promise<Customer | null> {
  const raw = (code ?? '').trim();
  const compact = raw.replace(/[\s-]/g, '').toUpperCase();
  const number = /^(LY)?[0-9A-F]{6,12}$/.test(compact) ? `LY${compact.replace(/^LY/, '')}` : null;
  const qr = /^[a-f0-9]{16,64}$/i.test(raw) ? raw.toLowerCase() : null;
  if (!number && !qr) return null;

  const row = await one<Record<string, unknown>>(
    `select cu.* from cards c join customers cu on cu.id = c.customer_id and cu.merchant_id = c.merchant_id
     where c.merchant_id = ? and (upper(replace(c.card_number, '-', '')) = ? or lower(c.card_code) = ?)
     limit 1`,
    [merchantId, number ?? '', qr ?? '']
  );
  return row ? mapCustomer(row) : null;
}

export function normalizePhone(input: string): string {
  const western = input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  return western.replace(/[\s()-]/g, '').trim();
}

/**
 * Public join. One card per customer per program, and the card starts empty:
 * no welcome bonus is granted here, only on the first cashier operation.
 */
export async function joinProgram(input: {
  slug: string;
  fullName: string;
  phone: string;
  marketingOptIn: boolean;
}): Promise<{ cardCode: string; created: boolean; programName: string }> {
  const found = await getPublicProgram(input.slug);
  if (!found) throw new RepoError('program_not_found');
  if (!found.program.is_active || !found.program.join_enabled) throw new RepoError('join_closed');

  const fullName = input.fullName.trim().replace(/\s+/g, ' ');
  if (fullName.length < 2) throw new RepoError('name_required');

  const phone = normalizePhone(input.phone);
  if (!isValidPhone(found.merchant.country, phone)) throw new RepoError('phone_invalid');

  const merchantId = found.program.merchant_id;
  const time = ts();
  const customer = await findCustomerByPhone(merchantId, phone);

  if (customer) {
    // The public form proves nothing about who owns this number, so an existing
    // customer is never handed a card code here, and their marketing consent is
    // left exactly as it is. The shop verifies in person.
    throw new RepoError('join.verify_required');
  }
  if (await overLimit(merchantId, 'customers')) throw new RepoError('join_closed');

  // The customer and the card are created together: never a customer without a card.
  let cardId: string;
  try {
    cardId = await withTransaction(async (tx) => {
      const customerId = newId();
      await mutate(
        tx,
        `insert into customers (id, merchant_id, full_name, phone, total_visits, total_spent, marketing_opt_in,
                                auth_provider, created_at, updated_at)
         values (?, ?, ?, ?, 0, 0, ?, 'local', ?, ?)`,
        [customerId, merchantId, fullName, phone, input.marketingOptIn ? 1 : 0, time, time]
      );
      return insertCardTx(tx, merchantId, customerId, found.program.id, time);
    });
  } catch (error) {
    // the same number sent twice at once: the second one is an existing customer
    if (isUniqueViolation(error)) throw new RepoError('join.verify_required');
    throw error;
  }
  const card = await one<{ card_code: string | null }>('select card_code from cards where id = ?', [cardId]);
  return { cardCode: card?.card_code ?? '', created: true, programName: found.program.name };
}

/** Records the loyalty card made from an order, so its tracking page can link to it. */
export async function setOrderLoyaltyCard(merchantId: string, orderId: string, cardCode: string): Promise<void> {
  await run('update orders set loyalty_card_code = ?, updated_at = ? where id = ? and merchant_id = ?', [
    cardCode,
    ts(),
    orderId,
    merchantId,
  ]);
}

/** A guest rates their own order once, after the kitchen marked it ready. */
export async function rateOrder(rawSlug: string, trackingToken: string, rating: number): Promise<boolean> {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return false;
  const order = await getPublicOrder(rawSlug, trackingToken);
  if (!order || (order.status !== 'ready' && order.status !== 'served')) return false;
  await run('insert into order_ratings (order_id, merchant_id, rating, created_at) values (?, ?, ?, ?) on conflict (order_id) do nothing', [
    order.id,
    order.merchant_id,
    rating,
    ts(),
  ]);
  return true;
}

export async function getOrderRating(orderId: string): Promise<number | null> {
  const row = await one<{ rating: number }>('select rating from order_ratings where order_id = ?', [orderId]);
  return row ? Number(row.rating) : null;
}

export async function getAppBaseUrl(): Promise<string> {
  const configured = await getPlatformSetting('app_url');
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL;
  const base = configured || fromEnv || vercelBaseUrl() || 'http://localhost:3000';
  return base.replace(/\/+$/, '');
}

export async function joinUrlFor(slug: string | null): Promise<string> {
  const base = await getAppBaseUrl();
  return `${base}${joinPath(slug)}`;
}


/* ------------------------------------------------------------- digital menu */

function mapMenuSection(row: Record<string, unknown>): MenuSection {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    name_ar: String(row.name_ar),
    name_en: (row.name_en as string) ?? null,
    icon: (row.icon as string) ?? null,
    sort_order: Number(row.sort_order ?? 0),
    is_active: bool(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapMenuItem(row: Record<string, unknown>): MenuItem {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    section_id: String(row.section_id),
    name_ar: String(row.name_ar),
    name_en: (row.name_en as string) ?? null,
    description_ar: (row.description_ar as string) ?? null,
    description_en: (row.description_en as string) ?? null,
    price: Number(row.price ?? 0),
    image_url: (row.image_url as string) ?? null,
    icon: (row.icon as string) ?? null,
    badge: row.badge === 'new' || row.badge === 'featured' ? row.badge : null,
    prep_minutes: row.prep_minutes === null || row.prep_minutes === undefined ? null : Number(row.prep_minutes),
    calories: row.calories === null || row.calories === undefined ? null : Number(row.calories),
    is_available: bool(row.is_available),
    sort_order: Number(row.sort_order ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

/** Sections in display order, each with its items in display order. */
export async function listMenu(merchantId: string): Promise<MenuSectionWithItems[]> {
  const sections = (
    await all<Record<string, unknown>>(
      'select * from menu_sections where merchant_id = ? order by sort_order asc, created_at asc',
      [merchantId]
    )
  ).map(mapMenuSection);
  const items = (
    await all<Record<string, unknown>>(
      'select * from menu_items where merchant_id = ? order by sort_order asc, created_at asc',
      [merchantId]
    )
  ).map(mapMenuItem);

  return sections.map((section) => ({
    ...section,
    items: items.filter((item) => item.section_id === section.id),
  }));
}

export async function createMenuSection(
  merchantId: string,
  input: { name_ar: string; name_en: string | null; icon?: string | null }
): Promise<void> {
  const last = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_sections where merchant_id = ?',
    [merchantId]
  );
  const time = ts();
  await run(
    `insert into menu_sections (id, merchant_id, name_ar, name_en, icon, sort_order, is_active, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [newId(), merchantId, input.name_ar, input.name_en, input.icon ?? null, Number(last?.n ?? 0) + 1, time, time]
  );
}

export async function updateMenuSection(
  merchantId: string,
  sectionId: string,
  input: { name_ar: string; name_en: string | null; icon?: string | null }
): Promise<void> {
  await run(
    'update menu_sections set name_ar = ?, name_en = ?, icon = coalesce(?, icon), updated_at = ? where id = ? and merchant_id = ?',
    [input.name_ar, input.name_en, input.icon ?? null, ts(), sectionId, merchantId]
  );
}

export async function setSectionIcon(merchantId: string, sectionId: string, icon: string | null): Promise<void> {
  await run('update menu_sections set icon = ?, updated_at = ? where id = ? and merchant_id = ?', [
    icon,
    ts(),
    sectionId,
    merchantId,
  ]);
}

/** Customer-menu look: theme and brand colour live on the merchant. */
export async function updateMenuAppearance(
  merchantId: string,
  input: { menu_theme: 'dark' | 'light'; brand_color: string | null }
): Promise<void> {
  await run('update merchants set menu_theme = ?, brand_color = ?, updated_at = ? where id = ?', [
    input.menu_theme,
    input.brand_color,
    ts(),
    merchantId,
  ]);
}

export async function deleteMenuSection(merchantId: string, sectionId: string): Promise<void> {
  await run('delete from menu_items where section_id = ? and merchant_id = ?', [sectionId, merchantId]);
  await run('delete from menu_sections where id = ? and merchant_id = ?', [sectionId, merchantId]);
}

/** Swaps sort_order with the neighbour above or below, inside the same merchant. */
async function moveWithin(
  table: 'menu_sections' | 'menu_items',
  merchantId: string,
  id: string,
  direction: 'up' | 'down',
  extraWhere = '',
  extraParams: string[] = []
): Promise<void> {
  const rows = await all<Record<string, unknown>>(
    `select id, sort_order from ${table} where merchant_id = ? ${extraWhere} order by sort_order asc, created_at asc`,
    [merchantId, ...extraParams]
  );
  const index = rows.findIndex((row) => String(row.id) === id);
  if (index < 0) return;
  const swapWith = direction === 'up' ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= rows.length) return;

  const a = rows[index];
  const b = rows[swapWith];
  await run(`update ${table} set sort_order = ? where id = ? and merchant_id = ?`, [
    Number(b.sort_order ?? 0),
    String(a.id),
    merchantId,
  ]);
  await run(`update ${table} set sort_order = ? where id = ? and merchant_id = ?`, [
    Number(a.sort_order ?? 0),
    String(b.id),
    merchantId,
  ]);
}

export async function moveMenuSection(merchantId: string, sectionId: string, direction: 'up' | 'down') {
  await moveWithin('menu_sections', merchantId, sectionId, direction);
}

export async function moveMenuItem(merchantId: string, itemId: string, direction: 'up' | 'down') {
  const item = await one<Record<string, unknown>>(
    'select section_id from menu_items where id = ? and merchant_id = ?',
    [itemId, merchantId]
  );
  if (!item) return;
  await moveWithin('menu_items', merchantId, itemId, direction, 'and section_id = ?', [String(item.section_id)]);
}

export interface MenuItemInput {
  section_id: string;
  name_ar: string;
  name_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  price: number;
  is_available: boolean;
  badge?: 'new' | 'featured' | null;
  prep_minutes?: number | null;
  calories?: number | null;
  /** A key from lib/menu-icons, or null to use the section's icon. */
  icon?: string | null;
}

async function assertSection(merchantId: string, sectionId: string): Promise<void> {
  const section = await one<{ id: string }>(
    'select id from menu_sections where id = ? and merchant_id = ?',
    [sectionId, merchantId]
  );
  if (!section) throw new RepoError('menu.section_missing');
}

export async function createMenuItem(merchantId: string, input: MenuItemInput): Promise<string> {
  await assertSection(merchantId, input.section_id);
  if (await overLimit(merchantId, 'items')) throw new RepoError('menu.plan_item_limit');
  const last = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_items where merchant_id = ? and section_id = ?',
    [merchantId, input.section_id]
  );
  const time = ts();
  const itemId = newId();
  await run(
    `insert into menu_items (id, merchant_id, section_id, name_ar, name_en, description_ar, description_en, price,
                             image_url, badge, prep_minutes, calories, is_available, sort_order, created_at, updated_at, icon)
     values (?, ?, ?, ?, ?, ?, ?, ?, null, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      itemId,
      merchantId,
      input.section_id,
      input.name_ar,
      input.name_en,
      input.description_ar,
      input.description_en,
      input.price,
      input.badge ?? null,
      input.prep_minutes ?? null,
      input.calories ?? null,
      input.is_available ? 1 : 0,
      Number(last?.n ?? 0) + 1,
      time,
      time,
      input.icon ?? null,
    ]
  );
  return itemId;
}

export async function updateMenuItem(
  merchantId: string,
  itemId: string,
  input: Omit<MenuItemInput, 'section_id'>
): Promise<void> {
  await run(
    `update menu_items
        set name_ar = ?, name_en = ?, description_ar = ?, description_en = ?, price = ?, badge = ?,
            prep_minutes = ?, calories = ?, is_available = ?, icon = ?, updated_at = ?
      where id = ? and merchant_id = ?`,
    [
      input.name_ar,
      input.name_en,
      input.description_ar,
      input.description_en,
      input.price,
      input.badge ?? null,
      input.prep_minutes ?? null,
      input.calories ?? null,
      input.is_available ? 1 : 0,
      input.icon ?? null,
      ts(),
      itemId,
      merchantId,
    ]
  );
}

export async function setMenuItemAvailability(
  merchantId: string,
  itemId: string,
  available: boolean
): Promise<void> {
  await run('update menu_items set is_available = ?, updated_at = ? where id = ? and merchant_id = ?', [
    available ? 1 : 0,
    ts(),
    itemId,
    merchantId,
  ]);
}

/**
 * Saves the order of one section's items exactly as the merchant dropped them.
 * Every write is scoped to the merchant and to that section.
 */
export async function reorderMenuItems(merchantId: string, sectionId: string, orderedIds: string[]): Promise<void> {
  const time = ts();
  for (let index = 0; index < orderedIds.length; index += 1) {
    await run(
      'update menu_items set sort_order = ?, updated_at = ? where id = ? and merchant_id = ? and section_id = ?',
      [index + 1, time, orderedIds[index], merchantId, sectionId]
    );
  }
}

export async function setMenuItemImage(
  merchantId: string,
  itemId: string,
  imageUrl: string | null
): Promise<void> {
  const old = await one<{ image_url: string | null }>('select image_url from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  await run('update menu_items set image_url = ?, updated_at = ? where id = ? and merchant_id = ?', [
    imageUrl,
    ts(),
    itemId,
    merchantId,
  ]);
  if (old?.image_url && old.image_url !== imageUrl) await releaseMedia(old.image_url);
}

export async function deleteMenuItem(merchantId: string, itemId: string): Promise<void> {
  const old = await one<{ image_url: string | null }>('select image_url from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  await run('delete from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  await releaseMedia(old?.image_url);
}

export async function menuUrlFor(menuSlug: string | null): Promise<string> {
  const base = await getAppBaseUrl();
  const value = (menuSlug ?? '').trim();
  return value ? `${base}/m/${encodeURIComponent(value)}` : `${base}/m`;
}

/**
 * Public menu for one branch. No session: it only returns what a guest at the
 * table may see, and items marked unavailable are left out entirely.
 */
/**
 * The public menu for one branch slug. Wrapped in React's cache() so the page and
 * its generateMetadata share one read per request; outside rendering it reads fresh.
 */
export const getPublicMenu = cache((rawSlug: string) =>
  // next dev reads fresh, so a change made straight in the database shows at once
  process.env.NODE_ENV === 'production' ? cachedPublicMenu(rawSlug) : readPublicMenu(rawSlug)
);

/*
 * Across requests the menu is kept in Next's data cache (shared by every Vercel
 * instance) for up to 5 minutes. Any write to a table the menu is built from
 * clears it at once (db.ts calls revalidateTag), so an edit or a sold-out item
 * shows on the next visit. Order prices are never taken from here: orders are
 * priced from the database (priceOrderLines).
 */
const cachedPublicMenu = unstable_cache((rawSlug: string) => readPublicMenu(rawSlug), ['public-menu-v1'], {
  tags: [PUBLIC_MENU_TAG],
  revalidate: 300,
});

async function readPublicMenu(rawSlug: string): Promise<PublicMenu | null> {
  const slug = decodeSlug(rawSlug);
  if (!slug) return null;

  const branch = await one<Record<string, unknown>>(
    `select b.id, b.name, b.city, b.address, b.phone, b.menu_slug, b.merchant_id,
            m.name as merchant_name, m.logo_url, m.currency, m.phone as merchant_phone,
            m.menu_theme, m.brand_color, m.country, m.timezone
       from branches b
       join merchants m on m.id = b.merchant_id
      where b.menu_slug = ? and b.is_active = 1`,
    [slug]
  );
  if (!branch) return null;

  const merchantId = String(branch.merchant_id);
  // independent reads, sent together so the page waits for one round trip, not six
  const [sectionRows, itemRows, optionRows, program, ratingRow, siblings] = await Promise.all([
    all<Record<string, unknown>>(
      'select * from menu_sections where merchant_id = ? and is_active = 1 order by sort_order asc, created_at asc',
      [merchantId]
    ),
    all<Record<string, unknown>>(
      'select * from menu_items where merchant_id = ? and is_available = 1 order by sort_order asc, created_at asc',
      [merchantId]
    ),
    all<Record<string, unknown>>(
      `select g.id as group_id, g.item_id, g.name_ar, g.name_en, g.kind, g.is_required,
              o.id as option_id, o.name_ar as option_name_ar, o.name_en as option_name_en,
              o.price_delta, o.is_default
         from menu_item_option_groups g
         left join menu_item_options o on o.group_id = g.id
        where g.merchant_id = ?
        order by g.sort_order asc, o.sort_order asc`,
      [merchantId]
    ),
    getActiveProgram(merchantId),
    one<{ n: number; avg: number | null }>(
      'select count(*) as n, avg(rating)::float as avg from order_ratings where merchant_id = ?',
      [merchantId]
    ),
    all<{ name: string; city: string | null; menu_slug: string }>(
      `select name, city, menu_slug from branches
        where merchant_id = ? and is_active = 1 and menu_slug is not null and id <> ?
        order by created_at asc`,
      [merchantId, String(branch.id)]
    ),
  ]);
  const sections = sectionRows.map(mapMenuSection);
  const items = itemRows.map(mapMenuItem);

  const groupsByItem = new Map<string, MenuOptionGroup[]>();
  for (const row of optionRows) {
    const itemId = String(row.item_id);
    const list = groupsByItem.get(itemId) ?? [];
    const groupId = String(row.group_id);
    let group = list.find((entry) => entry.id === groupId);
    if (!group) {
      group = {
        id: groupId,
        name_ar: String(row.name_ar),
        name_en: (row.name_en as string) ?? null,
        kind: row.kind === 'multi' ? 'multi' : 'single',
        is_required: Number(row.is_required ?? 0) === 1,
        options: [],
      };
      list.push(group);
      groupsByItem.set(itemId, list);
    }
    if (row.option_id) {
      group.options.push({
        id: String(row.option_id),
        name_ar: String(row.option_name_ar),
        name_en: (row.option_name_en as string) ?? null,
        price_delta: Number(row.price_delta ?? 0),
        is_default: Number(row.is_default ?? 0) === 1,
      });
    }
  }

  return {
    merchant: {
      id: merchantId,
      name: String(branch.merchant_name),
      logo_url: (branch.logo_url as string) ?? null,
      currency: String(branch.currency),
      country: String(branch.country ?? ''),
      timezone: String(branch.timezone ?? 'UTC'),
      phone: (branch.merchant_phone as string) ?? null,
      menu_theme: branch.menu_theme === 'light' ? 'light' : 'dark',
      brand_color: (branch.brand_color as string) ?? null,
    },
    branch: {
      id: String(branch.id),
      name: String(branch.name),
      city: (branch.city as string) ?? null,
      phone: (branch.phone as string) ?? null,
      menu_slug: String(branch.menu_slug),
      address: (branch.address as string) ?? null,
    },
    sections: sections
      .map((section) => ({
        id: section.id,
        name_ar: section.name_ar,
        name_en: section.name_en,
        icon: section.icon,
        items: items
          .filter((item) => item.section_id === section.id)
          // A group with no options yet is hidden: shown as required, it would make the item impossible to order.
          .map((item) => ({
            ...item,
            option_groups: (groupsByItem.get(item.id) ?? []).filter((group) => group.options.length > 0),
          })),
      }))
      .filter((section) => section.items.length > 0),
    loyalty_slug: program?.join_enabled ? program.slug : null,
    // shown once a few guests have rated, so one early rating does not stand for the shop
    rating: ratingRow && Number(ratingRow.n) >= 3 ? { average: Number(ratingRow.avg ?? 0), count: Number(ratingRow.n) } : null,
    other_branches: siblings,
  };
}


/* ------------------------------------------------------------------ orders */

function mapOrderItem(row: Record<string, unknown>): OrderItem {
  return {
    id: String(row.id),
    order_id: String(row.order_id),
    item_id: (row.item_id as string) ?? null,
    name_ar: String(row.name_ar),
    name_en: (row.name_en as string) ?? null,
    unit_price: Number(row.unit_price ?? 0),
    qty: Number(row.qty ?? 1),
    added_later: Number(row.added_later ?? 0) === 1,
  };
}

async function attachOrderOptions(merchantId: string, orders: Order[]): Promise<Order[]> {
  if (orders.length === 0) return orders;
  const orderIds = orders.map((order) => order.id);
  const rows = await all<Record<string, unknown>>(
    `select order_item_id, group_name, option_name, price_delta from order_item_options
      where merchant_id = ? and order_id in (${orderIds.map(() => '?').join(',')})`,
    [merchantId, ...orderIds]
  );
  const byItem = new Map<string, { group_name: string; option_name: string; price_delta: number }[]>();
  for (const row of rows) {
    const key = String(row.order_item_id);
    const list = byItem.get(key) ?? [];
    list.push({
      group_name: String(row.group_name),
      option_name: String(row.option_name),
      price_delta: Number(row.price_delta ?? 0),
    });
    byItem.set(key, list);
  }
  return orders.map((order) => ({
    ...order,
    items: order.items.map((item) => ({ ...item, options: byItem.get(item.id) ?? [] })),
  }));
}

function mapOrder(row: Record<string, unknown>, items: OrderItem[]): Order {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    branch_id: String(row.branch_id),
    branch_name: (row.branch_name as string) ?? undefined,
    order_number: Number(row.order_number ?? 0),
    mode: row.mode === 'pickup' || row.mode === 'delivery' ? row.mode : 'dine_in',
    table_label: (row.table_label as string) ?? null,
    customer_name: (row.customer_name as string) ?? null,
    customer_phone: (row.customer_phone as string) ?? null,
    note: (row.note as string) ?? null,
    delivery_address: (row.delivery_address as string) ?? null,
    delivery_fee: Number(row.delivery_fee ?? 0),
    loyalty_card_code: (row.loyalty_card_code as string) ?? null,
    status: String(row.status ?? 'new') as OrderStatus,
    total: Number(row.total ?? 0),
    items_added_at: (row.items_added_at as string) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    items,
    currency: (row.currency as string) ?? undefined,
  };
}

export interface NewOrderInput {
  branch_id: string;
  mode: OrderMode;
  table_label: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  note: string | null;
  delivery_address?: string | null;
  /** The browser the order came from, so a guest who orders again is recognised. */
  device_id?: string | null;
  items: { item_id: string; qty: number; option_ids?: string[] }[];
}

export interface GuestOrderResult {
  id: string;
  order_number: number;
  tracking_token: string;
  /** true: the items went onto the order the guest had already sent, not a new one. */
  merged: boolean;
  /** the whole order after this send */
  total: number;
  /** what this send added, before any fee already on the order */
  added_subtotal: number;
  /** another order of the same guest is already with the kitchen */
  other_in_progress: boolean;
}

/**
 * How long a guest may keep adding to the order they sent. A sitting is a couple of
 * hours; without a window an order nobody started would swallow the same table's
 * order the next day.
 */
export const ORDER_MERGE_WINDOW_MINUTES = 180;

async function startOfLocalDay(merchantId: string): Promise<string> {
  const row = await one<{ timezone: string | null }>('select timezone from merchants where id = ?', [merchantId]);
  return zonedDayStart(row?.timezone || 'UTC').startIso;
}

function mergeWindowStart(): string {
  return new Date(Date.now() - ORDER_MERGE_WINDOW_MINUTES * 60_000).toISOString();
}

/**
 * Which keys identify the guest for this order. A dine-in order belongs to its table;
 * a pickup or delivery order belongs to the device that sent it and the phone it left.
 * A key that does not apply for the mode is '' and matches nothing.
 */
function guestMatch(mode: OrderMode, table: string | null, phone: string | null, device: string | null) {
  if (mode === 'dine_in') return { table: (table ?? '').trim(), device: '', phone: '' };
  return { table: '', device: (device ?? '').trim(), phone: (phone ?? '').trim() };
}

type GuestMatch = { table: string; device: string; phone: string };

// Same shop, same branch, and the same table, device or phone. Never across shops,
// branches or tables, and the phone is compared digits-only.
const GUEST_MATCH_SQL = `(
        (? <> '' and table_label = ?)
     or (? <> '' and device_id = ?)
     or (? <> '' and regexp_replace(coalesce(customer_phone, ''), '[\\s()+-]', '', 'g') = ?)
      )`;

function guestMatchParams(key: GuestMatch): (string | number | null)[] {
  return [key.table, key.table, key.device, key.device, key.phone, key.phone];
}

function hasGuestKey(key: GuestMatch): boolean {
  return Boolean(key.table || key.device || key.phone);
}

/**
 * The order this guest is still building, when the kitchen has not started it.
 * Used before the open-order limits so adding items is never refused as "too many
 * orders" when it would not create one.
 */
export async function findOpenOrderForGuest(
  merchantId: string,
  branchId: string,
  who: { mode: OrderMode; table: string | null; phone: string | null; device: string | null }
): Promise<{ id: string; order_number: number; tracking_token: string } | null> {
  const key = guestMatch(who.mode, who.table, who.phone, who.device);
  if (!hasGuestKey(key)) return null;
  const row = await one<{ id: string; order_number: number; tracking_token: string }>(
    `select id, order_number, tracking_token
       from orders
      where merchant_id = ? and branch_id = ? and mode = ? and status = 'new' and created_at >= ?
        and ${GUEST_MATCH_SQL}
      order by created_at desc
      limit 1`,
    [merchantId, branchId, who.mode, mergeWindowStart(), ...guestMatchParams(key)]
  );
  return row ?? null;
}

/**
 * Prices the cart from the merchant's own menu rows, so a tampered request cannot
 * change what is charged. Every cart line keeps its own choices, so the same item
 * twice with different options stays two lines.
 */
async function priceOrderLines(
  merchantId: string,
  items: NewOrderInput['items']
): Promise<
  {
    item_id: string;
    name_ar: string;
    name_en: string | null;
    unit_price: number;
    qty: number;
    options: { group_name: string; option_name: string; price_delta: number }[];
  }[]
> {
  const wanted = items.filter((line) => line.qty > 0 && line.qty <= 50);
  if (wanted.length === 0) throw new RepoError('orders.empty');

  const rows = await all<Record<string, unknown>>(
    `select id, name_ar, name_en, price from menu_items
      where merchant_id = ? and is_available = 1 and id in (${wanted.map(() => '?').join(',')})`,
    [merchantId, ...wanted.map((line) => line.item_id)]
  );
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const lines = wanted
    .map((line) => {
      const item = byId.get(line.item_id);
      if (!item) return null;
      return {
        item_id: String(item.id),
        name_ar: String(item.name_ar),
        name_en: (item.name_en as string) ?? null,
        unit_price: Number(item.price ?? 0),
        qty: line.qty,
        option_ids: line.option_ids ?? [],
        options: [] as { group_name: string; option_name: string; price_delta: number }[],
      };
    })
    .filter((line): line is NonNullable<typeof line> => line !== null);

  if (lines.length === 0) throw new RepoError('orders.unavailable');
  // an item that ran out after it went into the cart: say so, never send a smaller order quietly
  if (lines.length < wanted.length) throw new RepoError('orders.itemGone');

  // paid options come from the merchant's own rows too
  const optionRows = wanted.length
    ? await all<Record<string, unknown>>(
        `select o.id, o.group_id, o.name_ar, o.name_en, o.price_delta, g.name_ar as group_name, g.item_id
           from menu_item_options o
           join menu_item_option_groups g on g.id = o.group_id
          where g.merchant_id = ? and g.item_id in (${wanted.map(() => '?').join(',')})`,
        [merchantId, ...wanted.map((line) => line.item_id)]
      )
    : [];
  const optionById = new Map(optionRows.map((row) => [String(row.id), row]));

  for (const line of lines) {
    const chosen = [...new Set(line.option_ids)]
      .map((id) => optionById.get(id))
      .filter((row): row is Record<string, unknown> => Boolean(row) && String(row!.item_id) === line.item_id);
    line.options = chosen.map((row) => ({
      group_name: String(row.group_name),
      option_name: String(row.name_ar),
      price_delta: Number(row.price_delta ?? 0),
    }));
    line.unit_price = line.unit_price + chosen.reduce((sum, row) => sum + Number(row.price_delta ?? 0), 0);
  }

  return lines.map((line) => ({
    item_id: line.item_id,
    name_ar: line.name_ar,
    name_en: line.name_en,
    unit_price: line.unit_price,
    qty: line.qty,
    options: line.options,
  }));
}

/** A second note from the same guest goes on the same order, not over the first. */
function mergeNote(existing: string | null, next: string | null): string | null {
  const before = (existing ?? '').trim();
  const after = (next ?? '').trim();
  if (!after) return existing;
  if (!before || before === after) return after;
  if (before.includes(after)) return before;
  return `${before} · ${after}`.slice(0, 500);
}

/**
 * Places a guest's order from the public menu. While the guest's own order is still
 * waiting to be started, the items go onto that order instead of opening a second
 * one; once the kitchen has started it (or the shop auto-accepts, so orders never
 * wait), this is a new order and `other_in_progress` tells the guest why.
 *
 * The decision and the write happen in one transaction under the same lock the
 * order numbers use, so two sends from the same table cannot both decide to merge
 * or both decide to create at the same moment.
 */
export async function placeGuestOrder(merchantId: string, input: NewOrderInput): Promise<GuestOrderResult> {
  const branch = await one<{ id: string }>('select id from branches where id = ? and merchant_id = ? and is_active = 1', [
    input.branch_id,
    merchantId,
  ]);
  if (!branch) throw new RepoError('orders.branchMissing');
  if (input.items.length === 0) throw new RepoError('orders.empty');
  if (input.items.length > 40) throw new RepoError('orders.tooMany');

  const lines = await priceOrderLines(merchantId, input.items);

  const settings = await getAppSettings(merchantId);
  // The delivery fee comes from the shop's settings, never from the request.
  if (input.mode === 'delivery' && !settings.menu.deliveryEnabled) throw new RepoError('orders.deliveryOff');
  const deliveryFee = input.mode === 'delivery' ? Math.max(0, Number(settings.menu.deliveryFee) || 0) : 0;
  const subtotal = lines.reduce((sum, line) => sum + line.unit_price * line.qty, 0);
  const deliveryMin = Math.max(0, Number(settings.menu.deliveryMin) || 0);
  if (input.mode === 'delivery' && deliveryMin > 0 && subtotal < deliveryMin) throw new RepoError('orders.deliveryMin');

  const dayStart = settings.cashier.numbering === 'daily' ? await startOfLocalDay(merchantId) : null;
  // the shop can let new orders go straight to the kitchen board
  const initialStatus = settings.cashier.autoAccept ? 'preparing' : 'new';
  const deviceId = (input.device_id ?? '').trim().slice(0, 64) || null;
  const phone = normalizePhone(input.customer_phone ?? '') || null;
  const key = guestMatch(input.mode, input.table_label, phone, deviceId);
  const windowStart = mergeWindowStart();
  const address = input.mode === 'delivery' ? input.delivery_address ?? null : null;

  return withTransaction(async (tx) => {
    await mutate(tx, 'select pg_advisory_xact_lock(hashtext(?::text))', [`order-number:${merchantId}`]);
    const time = ts();

    const insertLines = async (orderId: string, addedLater: boolean) => {
      for (const line of lines) {
        const orderItemId = newId();
        await mutate(
          tx,
          `insert into order_items (id, merchant_id, order_id, item_id, name_ar, name_en, unit_price, qty, added_later)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderItemId,
            merchantId,
            orderId,
            line.item_id,
            line.name_ar,
            line.name_en,
            line.unit_price,
            line.qty,
            addedLater ? 1 : 0,
          ]
        );
        for (const option of line.options) {
          await mutate(
            tx,
            `insert into order_item_options (id, merchant_id, order_id, order_item_id, group_name, option_name, price_delta)
             values (?, ?, ?, ?, ?, ?, ?)`,
            [newId(), merchantId, orderId, orderItemId, option.group_name, option.option_name, option.price_delta]
          );
        }
      }
    };

    // An order of this guest that is still waiting to be started takes these items.
    // A shop that auto-accepts has no such order: its orders are in the kitchen at once.
    const mergeable =
      initialStatus === 'new' && hasGuestKey(key)
        ? await selectOne<{
            id: string;
            order_number: number;
            tracking_token: string;
            delivery_fee: number;
            customer_name: string | null;
            customer_phone: string | null;
            note: string | null;
            delivery_address: string | null;
          }>(
            tx,
            `select id, order_number, tracking_token, delivery_fee, customer_name, customer_phone, note, delivery_address
               from orders
              where merchant_id = ? and branch_id = ? and mode = ? and status = 'new' and created_at >= ?
                and ${GUEST_MATCH_SQL}
              order by created_at desc
              limit 1
              for update`,
            [merchantId, input.branch_id, input.mode, windowStart, ...guestMatchParams(key)]
          )
        : null;

    if (mergeable) {
      await insertLines(mergeable.id, true);
      const sum = await selectOne<{ subtotal: number }>(
        tx,
        'select coalesce(sum(unit_price * qty), 0) as subtotal from order_items where order_id = ?',
        [mergeable.id]
      );
      const fee = Number(mergeable.delivery_fee ?? 0);
      const total = Number(sum?.subtotal ?? 0) + fee;
      await mutate(
        tx,
        `update orders
            set total = ?, note = ?, customer_name = ?, customer_phone = ?, delivery_address = ?,
                items_added_at = ?, updated_at = ?
          where id = ? and merchant_id = ?`,
        [
          total,
          mergeNote(mergeable.note, input.note),
          mergeable.customer_name ?? input.customer_name,
          mergeable.customer_phone ?? input.customer_phone,
          input.mode === 'delivery' ? address ?? mergeable.delivery_address : null,
          time,
          time,
          mergeable.id,
          merchantId,
        ]
      );
      return {
        id: mergeable.id,
        order_number: Number(mergeable.order_number),
        tracking_token: String(mergeable.tracking_token),
        merged: true,
        total,
        added_subtotal: subtotal,
        other_in_progress: false,
      };
    }

    // A new order: numbered under the same lock, so two orders of the same shop never
    // share a number (daily or running).
    const last = dayStart
      ? await selectOne<{ n: number }>(
          tx,
          'select coalesce(max(order_number), 0) as n from orders where merchant_id = ? and created_at >= ?',
          [merchantId, dayStart]
        )
      : await selectOne<{ n: number }>(tx, 'select coalesce(max(order_number), 0) as n from orders where merchant_id = ?', [
          merchantId,
        ]);
    const number = Number(last?.n ?? 0) + 1;
    const orderId = newId();
    // The public tracking page is opened with this token, never by guessing numbers.
    const trackingToken = randomBytes(16).toString('hex');
    const total = subtotal + deliveryFee;

    await mutate(
      tx,
      `insert into orders (id, merchant_id, branch_id, order_number, mode, table_label, customer_name, customer_phone,
                           note, status, total, tracking_token, delivery_address, delivery_fee, device_id, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        merchantId,
        input.branch_id,
        number,
        input.mode,
        input.table_label,
        input.customer_name,
        input.customer_phone,
        input.note,
        initialStatus,
        total,
        trackingToken,
        address,
        deliveryFee,
        deviceId,
        time,
        time,
      ]
    );
    await insertLines(orderId, false);

    // Is the kitchen already working on another order of this guest? The guest is
    // told so on their tracking page; it does not change what is written here.
    const inProgress = hasGuestKey(key)
      ? await selectOne<{ n: number }>(
          tx,
          `select count(*) as n from orders
            where merchant_id = ? and branch_id = ? and status in ('preparing', 'ready')
              and ${GUEST_MATCH_SQL}`,
          [merchantId, input.branch_id, ...guestMatchParams(key)]
        )
      : null;

    return {
      id: orderId,
      order_number: number,
      tracking_token: trackingToken,
      merged: false,
      total,
      added_subtotal: subtotal,
      other_in_progress: Number(inProgress?.n ?? 0) > 0,
    };
  });
}

async function attachItems(rows: Record<string, unknown>[]): Promise<Order[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => String(row.id));
  const items = (
    await all<Record<string, unknown>>(
      `select * from order_items where order_id in (${ids.map(() => '?').join(',')}) order by seq asc`,
      ids
    )
  ).map(mapOrderItem);
  const orders = rows.map((row) => mapOrder(row, items.filter((item) => item.order_id === String(row.id))));
  return attachOrderOptions(String(rows[0].merchant_id), orders);
}

/** Live queue for the staff screen: everything that is not served or cancelled. */
export async function listLiveOrders(merchantId: string, branchId?: string | null): Promise<Order[]> {
  const params: string[] = [merchantId];
  let where = "o.merchant_id = ? and o.status in ('new','preparing','ready')";
  if (branchId) {
    where += ' and o.branch_id = ?';
    params.push(branchId);
  }
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where ${where} order by o.created_at asc limit 60`,
    params
  );
  return attachItems(rows);
}

export async function listFinishedOrders(merchantId: string, limit = 20, branchId?: string | null): Promise<Order[]> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? and o.status in ('served','cancelled') ${branchId ? 'and o.branch_id = ?' : ''}
      order by o.updated_at desc limit ?`,
    branchId ? [merchantId, branchId, limit] : [merchantId, limit]
  );
  return attachItems(rows);
}

export async function listRecentOrders(merchantId: string, limit = 20): Promise<Order[]> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? order by o.created_at desc limit ?`,
    [merchantId, limit]
  );
  return attachItems(rows);
}

/** The whole order history for the CSV export, newest first. */
export async function listOrdersForExport(merchantId: string, limit = 20000): Promise<Order[]> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? order by o.created_at desc limit ?`,
    [merchantId, Math.max(1, Math.min(20000, Math.round(limit)))]
  );
  return attachItems(rows);
}

export async function getOrderById(merchantId: string, orderId: string): Promise<Order | null> {
  const rows = await all<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency, m.name as merchant_name
       from orders o join branches b on b.id = o.branch_id join merchants m on m.id = o.merchant_id
      where o.merchant_id = ? and o.id = ?`,
    [merchantId, orderId]
  );
  const [order] = await attachItems(rows);
  if (!order) return null;
  return { ...order, currency: String(rows[0].currency ?? 'EGP'), merchant_name: String(rows[0].merchant_name) };
}

/**
 * A cashier may only touch orders in their own branch, so the caller passes the
 * branch it is allowed to see (null = every branch, for owner and manager).
 * Returns false when the order is outside that scope.
 */
export async function setOrderStatus(
  merchantId: string,
  orderId: string,
  status: OrderStatus,
  branchScope: string | null = null
): Promise<boolean> {
  if (branchScope) {
    const row = await one<{ id: string }>('select id from orders where id = ? and merchant_id = ? and branch_id = ?', [
      orderId,
      merchantId,
      branchScope,
    ]);
    if (!row) return false;
  }
  const time = ts();
  await run('update orders set status = ?, updated_at = ? where id = ? and merchant_id = ?', [
    status,
    time,
    orderId,
    merchantId,
  ]);
  // the table's order is done: its open waiter calls are done too
  if (status === 'served' || status === 'cancelled') {
    await run(
      `update waiter_calls w set status = 'done', done_at = ?
         from orders o
        where o.id = ? and o.merchant_id = ? and o.table_label is not null
          and w.merchant_id = o.merchant_id and w.branch_id = o.branch_id and w.table_label = o.table_label
          and w.status = 'open'`,
      [time, orderId, merchantId]
    );
  }
  return true;
}

/**
 * Customer status page: the branch menu slug plus the order's own random
 * tracking token. A guessed or sequential order number gets nothing back.
 */
export async function getPublicOrder(rawSlug: string, trackingToken: string): Promise<Order | null> {
  const slug = decodeSlug(rawSlug);
  const token = (trackingToken ?? '').trim().toLowerCase();
  if (!slug || !/^[a-f0-9]{32}$/.test(token)) return null;
  const row = await one<Record<string, unknown>>(
    `select o.*, b.name as branch_name, m.currency, m.name as merchant_name
       from orders o
       join branches b on b.id = o.branch_id
       join merchants m on m.id = o.merchant_id
      where b.menu_slug = ? and o.tracking_token = ?`,
    [slug, token]
  );
  if (!row) return null;
  const items = (
    await all<Record<string, unknown>>('select * from order_items where order_id = ? order by seq asc', [String(row.id)])
  ).map(mapOrderItem);
  const [withOptions] = await attachOrderOptions(String(row.merchant_id), [mapOrder(row, items)]);
  return {
    ...withOptions,
    // the public page never shows a full phone number
    customer_phone: maskPhone(withOptions.customer_phone),
    currency: String(row.currency ?? 'EGP'),
    merchant_name: String(row.merchant_name),
  };
}

/* ----------------------------------------------------------------- mappers */

function mapMerchant(row: Record<string, unknown>): Merchant {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: (row.slug as string) ?? null,
    country: String(row.country),
    currency: String(row.currency),
    phone: (row.phone as string) ?? null,
    email: (row.email as string) ?? null,
    logo_url: (row.logo_url as string) ?? null,
    timezone: String(row.timezone ?? 'Asia/Riyadh'),
    default_locale: String(row.default_locale ?? 'ar'),
    menu_theme: row.menu_theme === 'light' ? 'light' : 'dark',
    brand_color: (row.brand_color as string) ?? null,
    onboarding_completed: bool(row.onboarding_completed),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapStaff(row: Record<string, unknown>): Staff {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    user_id: (row.user_id as string) ?? null,
    email: String(row.email),
    full_name: (row.full_name as string) ?? null,
    phone: (row.phone as string) ?? null,
    role: row.role as Role,
    branch_id: (row.branch_id as string) ?? null,
    status: row.status as Staff['status'],
    is_platform_admin: bool(row.is_platform_admin),
    admin_role: row.admin_role === 'support' ? 'support' : 'full',
    invite_token: String(row.invite_token),
    invited_at: String(row.invited_at),
    accepted_at: (row.accepted_at as string) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapBranch(row: Record<string, unknown>): Branch {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    name: String(row.name),
    code: (row.code as string) ?? null,
    menu_slug: (row.menu_slug as string) ?? null,
    address: (row.address as string) ?? null,
    city: (row.city as string) ?? null,
    country: (row.country as string) ?? null,
    phone: (row.phone as string) ?? null,
    is_active: bool(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapProgram(row: Record<string, unknown>): Program {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    name: String(row.name),
    slug: (row.slug as string) ?? null,
    description: (row.description as string) ?? null,
    type: row.type as Program['type'],
    points_per_currency: Number(row.points_per_currency ?? 1),
    currency_per_point:
      row.currency_per_point === null || row.currency_per_point === undefined
        ? Number(row.points_per_currency ?? 1) > 0
          ? 1 / Number(row.points_per_currency ?? 1)
          : 1
        : Number(row.currency_per_point),
    stamps_required: row.stamps_required === null || row.stamps_required === undefined ? null : Number(row.stamps_required),
    reward_title: (row.reward_title as string) ?? null,
    reward_description: (row.reward_description as string) ?? null,
    reward_cost_points: Number(row.reward_cost_points ?? 0),
    logo_url: (row.logo_url as string) ?? null,
    background_color: String(row.background_color ?? '#0f172a'),
    text_color: String(row.text_color ?? '#ffffff'),
    terms: (row.terms as string) ?? null,
    min_minutes_between_stamps: Number(row.min_minutes_between_stamps ?? 30),
    max_invoice_amount:
      row.max_invoice_amount === null || row.max_invoice_amount === undefined ? null : Number(row.max_invoice_amount),
    invoice_required: bool(row.invoice_required),
    welcome_points: Number(row.welcome_points ?? 0),
    join_enabled: bool(row.join_enabled),
    is_active: bool(row.is_active),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

function mapReward(row: Record<string, unknown>): ProgramReward {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    program_id: String(row.program_id),
    title: String(row.title),
    cost_points: Number(row.cost_points ?? 0),
    description: (row.description as string) ?? null,
    sort_order: Number(row.sort_order ?? 0),
    is_active: bool(row.is_active),
  };
}

function mapCustomer(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    full_name: String(row.full_name),
    phone: String(row.phone),
    email: (row.email as string) ?? null,
    birthday: (row.birthday as string) ?? null,
    notes: (row.notes as string) ?? null,
    total_visits: Number(row.total_visits ?? 0),
    total_spent: Number(row.total_spent ?? 0),
    marketing_opt_in: bool(row.marketing_opt_in),
    auth_provider: String(row.auth_provider ?? 'local'),
    external_id: (row.external_id as string) ?? null,
    created_at: String(row.created_at),
  };
}

function mapCard(row: Record<string, unknown>): Card {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    customer_id: String(row.customer_id),
    program_id: String(row.program_id),
    card_number: String(row.card_number),
    card_code: (row.card_code as string) ?? null,
    welcome_granted: bool(row.welcome_granted),
    points: Number(row.points ?? 0),
    stamps: Number(row.stamps ?? 0),
    balance: Number(row.balance ?? 0),
    status: row.status as Card['status'],
    issued_at: String(row.issued_at),
    expires_at: (row.expires_at as string) ?? null,
    last_visit_at: (row.last_visit_at as string) ?? null,
  };
}

/* ------------------------------------------------------------- alerts */

export interface AlertRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  params: string | null;
  severity: 'info' | 'warning' | 'critical';
  is_read: boolean;
  created_at: string;
  related_card_id: string | null;
  related_customer_id: string | null;
}

export async function listAlerts(merchantId: string, limit = 20): Promise<AlertRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select id, type, title, body, params, severity, is_read, created_at, related_card_id, related_customer_id
     from alerts where merchant_id = ? order by created_at desc limit ?`,
    [merchantId, limit]
  );
  return rows.map((row) => ({
    id: String(row.id),
    type: String(row.type),
    title: String(row.title),
    body: (row.body as string) ?? null,
    params: (row.params as string) ?? null,
    severity: (row.severity as AlertRow['severity']) ?? 'info',
    is_read: Number(row.is_read) === 1,
    created_at: String(row.created_at),
    related_card_id: (row.related_card_id as string) ?? null,
    related_customer_id: (row.related_customer_id as string) ?? null,
  }));
}

export async function countOpenOrders(merchantId: string, branchId?: string | null): Promise<number> {
  const params: string[] = [merchantId];
  let where = "merchant_id = ? and status in ('new','preparing','ready')";
  if (branchId) {
    where += ' and branch_id = ?';
    params.push(branchId);
  }
  const row = await one<{ total: number }>(`select count(*) as total from orders where ${where}`, params);
  return Number(row?.total ?? 0);
}

export async function countUnreadAlerts(merchantId: string): Promise<number> {
  const row = await one<{ total: number }>('select count(*) as total from alerts where merchant_id = ? and is_read = 0', [
    merchantId,
  ]);
  return Number(row?.total ?? 0);
}

export async function markAlertsRead(merchantId: string): Promise<void> {
  await run('update alerts set is_read = 1, closed_at = ? where merchant_id = ? and is_read = 0', [new Date().toISOString(), merchantId]);
}

export interface AttemptRow {
  id: string;
  kind: string;
  amount: number;
  invoice_number: string | null;
  reason: string;
  created_at: string;
  staff_name: string | null;
  card_number: string | null;
}

export async function listCashierAttempts(merchantId: string, limit = 20): Promise<AttemptRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select a.id, a.kind, a.amount, a.invoice_number, a.reason, a.created_at,
            s.full_name as staff_name, c.card_number as card_number
     from cashier_attempts a
     left join staff s on s.id = a.staff_id and s.merchant_id = a.merchant_id
     left join cards c on c.id = a.card_id and c.merchant_id = a.merchant_id
     where a.merchant_id = ?
     order by a.created_at desc limit ?`,
    [merchantId, limit]
  );
  return rows.map((row) => ({
    id: String(row.id),
    kind: String(row.kind),
    amount: Number(row.amount ?? 0),
    invoice_number: (row.invoice_number as string) ?? null,
    reason: String(row.reason),
    created_at: String(row.created_at),
    staff_name: (row.staff_name as string) ?? null,
    card_number: (row.card_number as string) ?? null,
  }));
}

/* ---- theme library + menu/cashier settings ---- */

export async function getMerchantTheme(merchantId: string): Promise<string> {
  const row = await one<{ theme: string | null }>('select theme from merchants where id = ?', [merchantId]);
  return row?.theme ?? '';
}

export async function setMerchantTheme(merchantId: string, theme: string): Promise<void> {
  await run('update merchants set theme = ?, updated_at = ? where id = ?', [theme, nowIso(), merchantId]);
}

export async function getAppSettings(merchantId: string): Promise<AppSettings> {
  const row = await one<{ app_settings: string | null }>('select app_settings from merchants where id = ?', [merchantId]);
  return parseSettings(row?.app_settings);
}

export async function saveAppSettings(merchantId: string, settings: AppSettings): Promise<void> {
  await run('update merchants set app_settings = ?, updated_at = ? where id = ?', [
    JSON.stringify(settings),
    nowIso(),
    merchantId,
  ]);
}


/* ------------------------------------------------- tables and waiter calls */

export async function listBranchTables(merchantId: string, branchId: string): Promise<{ id: string; label: string }[]> {
  const rows = await all<Record<string, unknown>>(
    'select id, label from branch_tables where merchant_id = ? and branch_id = ? and is_active = 1 order by sort_order asc, label asc',
    [merchantId, branchId]
  );
  return rows.map((row) => ({ id: String(row.id), label: String(row.label) }));
}

/** Replaces the branch's table list with the labels the owner typed. */
export async function saveBranchTables(merchantId: string, branchId: string, labels: string[]): Promise<void> {
  // the branch comes from a form: it must be one of this shop's
  if (!(await one('select id from branches where id = ? and merchant_id = ?', [branchId, merchantId]))) return;
  // the plan's cap counts every branch's tables; this branch's list is replaced
  const current = await one<{ total: number }>(
    'select count(*) as total from branch_tables where merchant_id = ? and branch_id = ? and is_active = 1',
    [merchantId, branchId]
  );
  // going down is always allowed; going up stops at the cap
  if (labels.length > Number(current?.total ?? 0) && (await overLimit(merchantId, 'tables', labels.length - Number(current?.total ?? 0)))) {
    throw new RepoError('plan_table_limit');
  }
  // replace the whole list at once: a failure halfway keeps the old tables
  const time = ts();
  await write([
    { sql: 'delete from branch_tables where merchant_id = ? and branch_id = ?', params: [merchantId, branchId] },
    ...labels.map((label, index) => ({
      sql: 'insert into branch_tables (id, merchant_id, branch_id, label, sort_order, is_active, created_at) values (?, ?, ?, ?, ?, 1, ?)',
      params: [newId(), merchantId, branchId, label, index + 1, time],
    })),
  ]);
}

export async function createWaiterCall(
  merchantId: string,
  branchId: string,
  tableLabel: string | null
): Promise<void> {
  // one open call per table, and no more than one every two minutes
  const recent = await one<{ id: string }>(
    `select id from waiter_calls
      where merchant_id = ? and branch_id = ? and status = 'open'
        and coalesce(table_label, '') = coalesce(?, '')
        and created_at >= ?
      limit 1`,
    [merchantId, branchId, tableLabel, new Date(Date.now() - 120_000).toISOString()]
  );
  if (recent) return;
  await run(
    'insert into waiter_calls (id, merchant_id, branch_id, table_label, status, created_at) values (?, ?, ?, ?, ?, ?)',
    [newId(), merchantId, branchId, tableLabel, 'open', ts()]
  );
}

export async function listOpenWaiterCalls(
  merchantId: string,
  branchId?: string | null
): Promise<{ id: string; table_label: string | null; created_at: string; branch_name: string }[]> {
  const rows = await all<Record<string, unknown>>(
    `select w.id, w.table_label, w.created_at, b.name as branch_name
       from waiter_calls w join branches b on b.id = w.branch_id
      where w.merchant_id = ? and w.status = 'open' and w.created_at >= ? ${branchId ? 'and w.branch_id = ?' : ''}
      order by w.created_at desc limit 20`,
    // a call nobody closed for an hour is stale: it no longer shows
    branchId ? [merchantId, new Date(Date.now() - 3_600_000).toISOString(), branchId] : [merchantId, new Date(Date.now() - 3_600_000).toISOString()]
  );
  return rows.map((row) => ({
    id: String(row.id),
    table_label: (row.table_label as string) ?? null,
    created_at: String(row.created_at),
    branch_name: String(row.branch_name),
  }));
}

export async function resolveWaiterCall(
  merchantId: string,
  id: string,
  branchScope: string | null = null
): Promise<boolean> {
  if (branchScope) {
    const row = await one<{ id: string }>(
      'select id from waiter_calls where id = ? and merchant_id = ? and branch_id = ?',
      [id, merchantId, branchScope]
    );
    if (!row) return false;
  }
  await run('update waiter_calls set status = ?, done_at = ? where id = ? and merchant_id = ?', ['done', ts(), id, merchantId]);
  return true;
}

/** The staff row for one id inside the merchant, used by the permission checks. */
export async function getStaffById(merchantId: string, staffId: string): Promise<Staff | null> {
  const row = await one<Record<string, unknown>>('select * from staff where id = ? and merchant_id = ?', [staffId, merchantId]);
  return row ? mapStaff(row) : null;
}


/* ------------------------------------------------------- menu item options */

export async function listItemOptionGroups(
  merchantId: string,
  itemId: string
): Promise<{ id: string; name_ar: string; kind: 'single' | 'multi'; is_required: boolean; options: { id: string; name_ar: string; price_delta: number }[] }[]> {
  const groups = await all<Record<string, unknown>>(
    'select * from menu_item_option_groups where merchant_id = ? and item_id = ? order by sort_order asc',
    [merchantId, itemId]
  );
  const options = await all<Record<string, unknown>>(
    `select o.* from menu_item_options o join menu_item_option_groups g on g.id = o.group_id
      where o.merchant_id = ? and g.item_id = ? order by o.sort_order asc`,
    [merchantId, itemId]
  );
  return groups.map((group) => ({
    id: String(group.id),
    name_ar: String(group.name_ar),
    kind: group.kind === 'multi' ? 'multi' : 'single',
    is_required: Number(group.is_required ?? 0) === 1,
    options: options
      .filter((option) => String(option.group_id) === String(group.id))
      .map((option) => ({
        id: String(option.id),
        name_ar: String(option.name_ar),
        price_delta: Number(option.price_delta ?? 0),
      })),
  }));
}

export async function createOptionGroup(
  merchantId: string,
  itemId: string,
  input: { name: string; kind: 'single' | 'multi'; is_required: boolean }
): Promise<void> {
  const owns = await one<{ id: string }>('select id from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  if (!owns) throw new RepoError('menu.itemMissing');
  const count = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_item_option_groups where item_id = ?',
    [itemId]
  );
  await run(
    'insert into menu_item_option_groups (id, merchant_id, item_id, name_ar, name_en, kind, is_required, sort_order) values (?, ?, ?, ?, null, ?, ?, ?)',
    [newId(), merchantId, itemId, input.name, input.kind, input.is_required ? 1 : 0, Number(count?.n ?? 0) + 1]
  );
}

export async function createOption(
  merchantId: string,
  itemId: string,
  groupId: string,
  input: { name: string; price_delta: number }
): Promise<void> {
  const owns = await one<{ id: string }>(
    'select id from menu_item_option_groups where id = ? and item_id = ? and merchant_id = ?',
    [groupId, itemId, merchantId]
  );
  if (!owns) throw new RepoError('menu.itemMissing');
  const count = await one<{ n: number }>(
    'select coalesce(max(sort_order), 0) as n from menu_item_options where group_id = ?',
    [groupId]
  );
  await run(
    'insert into menu_item_options (id, merchant_id, group_id, name_ar, name_en, price_delta, is_default, sort_order) values (?, ?, ?, ?, null, ?, 0, ?)',
    [newId(), merchantId, groupId, input.name, input.price_delta, Number(count?.n ?? 0) + 1]
  );
}

export async function deleteOptionGroup(merchantId: string, groupId: string): Promise<void> {
  await run('delete from menu_item_options where group_id = ? and merchant_id = ?', [groupId, merchantId]);
  await run('delete from menu_item_option_groups where id = ? and merchant_id = ?', [groupId, merchantId]);
}

export async function deleteOption(merchantId: string, optionId: string): Promise<void> {
  await run('delete from menu_item_options where id = ? and merchant_id = ?', [optionId, merchantId]);
}


export async function getMenuItem(merchantId: string, itemId: string): Promise<MenuItem | null> {
  const row = await one<Record<string, unknown>>('select * from menu_items where id = ? and merchant_id = ?', [itemId, merchantId]);
  return row ? mapMenuItem(row) : null;
}


/* ------------------------------------------------------------ plan prices */

/** Plan price in the shop's own currency, or null when that currency has no price yet. */
export async function planPriceMap(currency: string): Promise<Map<string, number | null>> {
  const plans = await all<Record<string, unknown>>('select id from plans where is_active = 1');
  const prices = await all<Record<string, unknown>>(
    'select plan_id, price from plan_prices where currency = ?',
    [currency.toUpperCase()]
  );
  const byId = new Map(prices.map((row) => [String(row.plan_id), Number(row.price)]));
  return new Map(plans.map((plan) => [String(plan.id), byId.get(String(plan.id)) ?? null]));
}

export async function setPlanPrice(planId: string, currency: string, price: number): Promise<void> {
  await run('insert into plan_prices (plan_id, currency, price) values (?, ?, ?) on conflict (plan_id, currency) do update set price = excluded.price', [
    planId,
    currency.toUpperCase(),
    price,
  ]);
}

/* ------------------------------------------------------- platform plans */

export type PlanAdminInput = {
  id: string;
  name: string;
  name_en: string | null;
  tagline: string | null;
  tagline_en: string | null;
  branch_limit: number | null;
  item_limit: number | null;
  staff_limit: number | null;
  table_limit: number | null;
  customer_limit: number | null;
  /** null = follow the platform trial, 0 = no trial, n = n days */
  trial_days: number | null;
  is_featured: boolean;
  features: string[];
  sort_order: number;
  is_active: boolean;
  prices: Record<string, number | null>;
};
export type PlanAdminRow = PlanAdminInput & { subscribers: number };

function nullableInt(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

/** Every plan, active or not, with its price in each currency the platform sells in. */
export async function listPlansAdmin(currencies: string[]): Promise<PlanAdminRow[]> {
  const rows = await all<Record<string, unknown>>(
    `select p.*, (select count(*) from subscriptions s where s.plan_id = p.id) as subscribers
       from plans p order by p.sort_order asc, p.id asc`
  );
  const priceRows = await all<Record<string, unknown>>('select plan_id, currency, price from plan_prices');

  const byPlan = new Map<string, Record<string, number | null>>();
  for (const row of priceRows) {
    const planId = String(row.plan_id);
    const bucket = byPlan.get(planId) ?? {};
    bucket[String(row.currency).toUpperCase()] = Number(row.price);
    byPlan.set(planId, bucket);
  }

  return rows.map((row) => {
    const stored = byPlan.get(String(row.id)) ?? {};
    const prices: Record<string, number | null> = {};
    for (const currency of currencies) prices[currency.toUpperCase()] = stored[currency.toUpperCase()] ?? null;
    let features: string[] = [];
    try {
      const parsed = JSON.parse(String(row.features ?? '[]'));
      features = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      features = [];
    }
    return {
      id: String(row.id),
      name: String(row.name),
      name_en: (row.name_en as string | null) || null,
      tagline: (row.tagline as string | null) || null,
      tagline_en: (row.tagline_en as string | null) || null,
      branch_limit: nullableInt(row.branch_limit),
      item_limit: nullableInt(row.item_limit),
      staff_limit: nullableInt(row.staff_limit),
      table_limit: nullableInt(row.table_limit),
      customer_limit: nullableInt(row.customer_limit),
      trial_days: row.trial_days === null || row.trial_days === undefined ? null : Number(row.trial_days),
      is_featured: bool(row.is_featured),
      features,
      sort_order: Number(row.sort_order ?? 0),
      is_active: bool(row.is_active),
      prices,
      subscribers: Number(row.subscribers ?? 0),
    };
  });
}

/** Writes every plan and its per-currency prices in one transaction. */
export async function savePlansAdmin(plans: PlanAdminInput[], currencies: string[]): Promise<void> {
  const codes = currencies.map((code) => code.toUpperCase());
  const statements: { sql: string; params: (string | number | null)[] }[] = [];

  for (const plan of plans) {
    const priced = codes.map((code) => ({ code, value: plan.prices[code] ?? null }));
    const first = priced.find((entry) => entry.value !== null) ?? null;

    statements.push({
      sql: `insert into plans (id, name, name_en, tagline, tagline_en, price, currency, branch_limit, item_limit, staff_limit,
                               table_limit, customer_limit, trial_days, is_featured, features, sort_order, is_active)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            on conflict(id) do update set
              name = excluded.name,
              name_en = excluded.name_en,
              tagline = excluded.tagline,
              tagline_en = excluded.tagline_en,
              price = excluded.price,
              currency = excluded.currency,
              branch_limit = excluded.branch_limit,
              item_limit = excluded.item_limit,
              staff_limit = excluded.staff_limit,
              table_limit = excluded.table_limit,
              customer_limit = excluded.customer_limit,
              trial_days = excluded.trial_days,
              is_featured = excluded.is_featured,
              features = excluded.features,
              sort_order = excluded.sort_order,
              is_active = excluded.is_active`,
      params: [
        plan.id,
        plan.name,
        plan.name_en,
        plan.tagline,
        plan.tagline_en,
        first?.value ?? 0,
        (first?.code ?? codes[0] ?? 'EGP').toUpperCase(),
        plan.branch_limit,
        plan.item_limit,
        plan.staff_limit,
        plan.table_limit,
        plan.customer_limit,
        plan.trial_days,
        plan.is_featured ? 1 : 0,
        JSON.stringify(plan.features),
        plan.sort_order,
        plan.is_active ? 1 : 0,
      ],
    });

    for (const entry of priced) {
      if (entry.value === null) {
        statements.push({
          sql: 'delete from plan_prices where plan_id = ? and currency = ?',
          params: [plan.id, entry.code],
        });
      } else {
        statements.push({
          sql: 'insert into plan_prices (plan_id, currency, price) values (?, ?, ?) on conflict (plan_id, currency) do update set price = excluded.price',
          params: [plan.id, entry.code, entry.value],
        });
      }
    }
  }

  await write(statements);
}

/**
 * Unfinished orders allowed at once: per phone number, and per table (a table
 * of friends may order from several phones, so it gets a little more room).
 */
export const MAX_OPEN_ORDERS_PER_PHONE = 3;
export const MAX_OPEN_ORDERS_PER_TABLE = 5;

/** Whether one more order would go over either limit. */
export async function tooManyOpenOrders(
  merchantId: string,
  branchId: string,
  who: { table: string | null; phone: string | null }
): Promise<boolean> {
  const row = await one<{ by_table: number; by_phone: number }>(
    `select count(*) filter (where ? <> '' and table_label = ?) as by_table,
            count(*) filter (where ? <> '' and regexp_replace(coalesce(customer_phone, ''), '[\\s()-]', '', 'g') = ?) as by_phone
       from orders
      where merchant_id = ? and branch_id = ? and status in ('new', 'preparing', 'ready')`,
    [who.table ?? '', who.table ?? '', who.phone ?? '', who.phone ?? '', merchantId, branchId]
  );
  return Number(row?.by_table ?? 0) >= MAX_OPEN_ORDERS_PER_TABLE || Number(row?.by_phone ?? 0) >= MAX_OPEN_ORDERS_PER_PHONE;
}

/* ------------------------------------------------- platform admin: shops */

export interface MerchantAdminView {
  merchant: Merchant & { extra_features: string; limit_overrides: string; admin_note: string | null; archived_at: string | null };
  sub: {
    plan_id: string;
    status: string;
    trial_ends_at: string | null;
    current_period_end: string | null;
    price_per_month: number;
    custom_price: number | null;
  } | null;
  owner: { user_id: string | null; email: string; full_name: string | null; phone: string | null } | null;
  counts: { branches: number; items: number; staff: number; tables: number; customers: number; orders: number };
}

export async function getMerchantAdmin(merchantId: string): Promise<MerchantAdminView | null> {
  const row = await one<Record<string, unknown>>('select * from merchants where id = ?', [merchantId]);
  if (!row || row.slug === 'platform-console') return null;
  const sub = await one<MerchantAdminView['sub'] & object>(
    'select plan_id, status, trial_ends_at, current_period_end, price_per_month, custom_price from subscriptions where merchant_id = ?',
    [merchantId]
  );
  const owner = await one<NonNullable<MerchantAdminView['owner']>>(
    "select user_id, email, full_name, phone from staff where merchant_id = ? and role = 'owner' order by created_at asc limit 1",
    [merchantId]
  );
  const counts = await one<Record<string, number>>(
    `select
       (select count(*) from branches where merchant_id = $1 and is_active = 1) as branches,
       (select count(*) from menu_items where merchant_id = $1) as items,
       (select count(*) from staff where merchant_id = $1 and role <> 'owner' and status in ('invited', 'active')) as staff,
       (select count(*) from branch_tables where merchant_id = $1 and is_active = 1) as tables,
       (select count(*) from customers where merchant_id = $1) as customers,
       (select count(*) from orders where merchant_id = $1) as orders`.replace(/\$1/g, '?'),
    Array(6).fill(merchantId)
  );
  return {
    merchant: {
      ...mapMerchant(row),
      extra_features: String(row.extra_features ?? '[]'),
      limit_overrides: String(row.limit_overrides ?? '{}'),
      admin_note: (row.admin_note as string | null) ?? null,
      archived_at: (row.archived_at as string | null) ?? null,
    },
    sub: sub
      ? { ...sub, price_per_month: Number(sub.price_per_month), custom_price: sub.custom_price === null ? null : Number(sub.custom_price) }
      : null,
    owner: owner ?? null,
    counts: {
      branches: Number(counts?.branches ?? 0),
      items: Number(counts?.items ?? 0),
      staff: Number(counts?.staff ?? 0),
      tables: Number(counts?.tables ?? 0),
      customers: Number(counts?.customers ?? 0),
      orders: Number(counts?.orders ?? 0),
    },
  };
}

/** Name, phone and the admin's private note; empty phone or note clears it. */
export async function updateMerchantByAdmin(merchantId: string, input: { name: string; phone: string | null; note: string | null }): Promise<void> {
  await run('update merchants set name = ?, phone = ?, admin_note = ?, updated_at = ? where id = ?', [
    input.name,
    input.phone,
    input.note,
    ts(),
    merchantId,
  ]);
}

export async function setMerchantLogo(merchantId: string, url: string | null): Promise<void> {
  await run('update merchants set logo_url = ?, updated_at = ? where id = ?', [url, ts(), merchantId]);
}

export async function setMerchantOverrides(merchantId: string, extraFeatures: string[], limits: Record<string, number>): Promise<void> {
  await run('update merchants set extra_features = ?, limit_overrides = ?, updated_at = ? where id = ?', [
    JSON.stringify(extraFeatures),
    JSON.stringify(limits),
    ts(),
    merchantId,
  ]);
}

export async function setMerchantArchived(merchantId: string, archived: boolean): Promise<void> {
  await run('update merchants set archived_at = ?, updated_at = ? where id = ?', [archived ? ts() : null, ts(), merchantId]);
}

/** A branch added by the admin: the plan's branch limit doesn't apply. */
export async function createBranchByAdmin(merchantId: string, name: string): Promise<void> {
  const time = ts();
  await run(
    `insert into branches (id, merchant_id, name, code, menu_slug, city, address, phone, is_active, created_at, updated_at)
     values (?, ?, ?, null, ?, null, null, null, 1, ?, ?)`,
    [newId(), merchantId, name, await newBranchMenuSlug(merchantId, { name, code: null }), time, time]
  );
}

export async function setBranchActiveByAdmin(merchantId: string, branchId: string, active: boolean): Promise<void> {
  await run('update branches set is_active = ?, updated_at = ? where id = ? and merchant_id = ?', [active ? 1 : 0, ts(), branchId, merchantId]);
}

/** Deletes a branch that never had an order; one with orders can only be switched off. */
export async function deleteBranchByAdmin(merchantId: string, branchId: string): Promise<void> {
  const used = await one<{ id: string }>('select id from orders where merchant_id = ? and branch_id = ? limit 1', [merchantId, branchId]);
  if (used) throw new RepoError('branch_has_orders');
  const left = await one<{ total: number }>('select count(*) as total from branches where merchant_id = ? and id <> ?', [merchantId, branchId]);
  if (Number(left?.total ?? 0) === 0) throw new RepoError('branch_last');
  await run('delete from branches where id = ? and merchant_id = ?', [branchId, merchantId]);
}

/**
 * Deletes a shop and everything in it, then the sign-in accounts that belonged
 * to it alone. Cannot be undone.
 */
export async function deleteMerchantFully(merchantId: string): Promise<void> {
  const row = await one<{ slug: string | null }>('select slug from merchants where id = ?', [merchantId]);
  if (!row || row.slug === 'platform-console') throw new RepoError('not_allowed');
  const users = await all<{ user_id: string }>(
    'select user_id from staff where merchant_id = ? and user_id is not null and is_platform_admin = 0',
    [merchantId]
  );
  await run('delete from merchants where id = ?', [merchantId]);
  for (const { user_id } of users) {
    await run('delete from users where id = ? and not exists (select 1 from staff where user_id = ?)', [user_id, user_id]);
  }
}

/** A short session as the shop's owner, opened by a platform admin to help. */
export async function createImpersonationSession(ownerUserId: string, adminUserId: string): Promise<string> {
  const token = newId() + newId().replace(/-/g, '');
  const expires = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  await run(
    'insert into sessions (id, user_id, expires_at, created_at, user_agent, ip, last_seen_at, impersonated_by) values (?, ?, ?, ?, ?, ?, ?, ?)',
    [sessionKey(token), ownerUserId, expires, ts(), 'admin-support', null, ts(), adminUserId]
  );
  return token;
}

export async function getSessionImpersonator(token: string): Promise<{ admin_id: string; admin_email: string | null } | null> {
  if (!token) return null;
  return one<{ admin_id: string; admin_email: string | null }>(
    'select s.impersonated_by as admin_id, u.email as admin_email from sessions s left join users u on u.id = s.impersonated_by where s.id = ? and s.impersonated_by is not null',
    [sessionKey(token)]
  );
}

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

/* ---------------------------------------------------------------- bookings */

function mapBooking(row: Record<string, unknown>): Booking {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    branch_id: String(row.branch_id),
    branch_name: row.branch_name === undefined || row.branch_name === null ? undefined : String(row.branch_name),
    reference: String(row.reference),
    booking_date: String(row.booking_date),
    booking_time: String(row.booking_time),
    party_size: Number(row.party_size),
    duration_min: Number(row.duration_min),
    customer_name: String(row.customer_name),
    customer_phone: String(row.customer_phone),
    customer_email: row.customer_email === undefined || row.customer_email === null ? null : String(row.customer_email),
    note: (row.note as string) ?? null,
    status: String(row.status) as BookingStatus,
    table_label: (row.table_label as string) ?? null,
    source: String(row.source ?? 'public'),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    status_at: (row.status_at as string) ?? null,
    email_sent_at: row.email_sent_at === undefined || row.email_sent_at === null ? null : String(row.email_sent_at),
    email_error: row.email_error === undefined || row.email_error === null ? null : String(row.email_error),
  };
}

export interface NewBookingInput {
  branch_id: string;
  booking_date: string;
  booking_time: string;
  party_size: number;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  note: string | null;
}

/** The bookings already in one branch's day, in the shape the slot maths needs. */
export async function bookingLoad(merchantId: string, branchId: string, day: string): Promise<BookingLoad[]> {
  const rows = await all<Record<string, unknown>>(
    `select booking_time, party_size, duration_min, status from bookings
      where merchant_id = ? and branch_id = ? and booking_date = ? and status in ('pending', 'confirmed', 'seated')`,
    [merchantId, branchId, day]
  );
  return rows.map((row) => ({
    time: String(row.booking_time),
    party: Number(row.party_size),
    duration: Number(row.duration_min),
    status: String(row.status),
  }));
}

/**
 * The shop's booking rules: the opening hours the slots come from, and the
 * slots themselves for the shop's slot length and turn.
 */
async function bookingRules(merchantId: string) {
  const settings = await getAppSettings(merchantId);
  const opensAt = isClock(settings.menu.opensAt) ? settings.menu.opensAt : DEFAULT_OPENING.opensAt;
  const closesAt = isClock(settings.menu.closesAt) ? settings.menu.closesAt : DEFAULT_OPENING.closesAt;
  return {
    settings,
    opensAt,
    closesAt,
    slots: slotsForDay({
      opensAt,
      closesAt,
      slotMinutes: settings.bookings.slotMinutes,
      turnMinutes: settings.bookings.turnMinutes,
    }),
  };
}

/**
 * Books a table. Everything the guest typed is checked here as well as in the
 * form: the day and the time have to be ones the shop still offers, the party
 * has to fit in the seats left, and one number cannot fill the room.
 */
export async function createBooking(
  merchantId: string,
  input: NewBookingInput
): Promise<{ id: string; reference: string; token: string; status: BookingStatus }> {
  const merchant = await getMerchant(merchantId);
  if (!merchant) throw new RepoError('bookings.shopMissing');
  const branch = await one<{ id: string }>('select id from branches where id = ? and merchant_id = ? and is_active = 1', [
    input.branch_id,
    merchantId,
  ]);
  if (!branch) throw new RepoError('bookings.branchMissing');

  const { settings, opensAt, slots } = await bookingRules(merchantId);
  const rules = settings.bookings;
  if (!rules.enabled) throw new RepoError('bookings.off');

  // the shop's own clock decides which days and times are still open
  const now = shopNow(merchant.timezone);
  if (!isDayKey(input.booking_date) || !isClock(input.booking_time)) throw new RepoError('bookings.slotFull');
  if (!slots.includes(input.booking_time)) throw new RepoError('bookings.slotFull');
  if (input.booking_date < now.day || input.booking_date > shiftDay(now.day, rules.daysAhead)) {
    throw new RepoError('bookings.slotFull');
  }

  const party = Math.round(Number(input.party_size) || 0);
  if (party < 1) throw new RepoError('bookings.partyRequired');
  if (party > rules.partyMax) throw new RepoError('bookings.partyTooBig');

  const name = input.customer_name.trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw new RepoError('bookings.nameRequired');
  const phone = normalizePhone(input.customer_phone);
  if (!isValidPhone(merchant.country, phone)) throw new RepoError('bookings.phoneRequired');
  // optional: when the guest gives an address the confirmation goes to it, and
  // when they do not the booking goes through exactly the same
  const email = normalizeEmail(input.customer_email);
  if (email && !isValidEmail(email)) throw new RepoError('bookings.emailInvalid');

  const notBefore = input.booking_date === now.day ? now.minutes + rules.leadMinutes : null;
  const initialStatus: BookingStatus = rules.confirmMode === 'manual' ? 'pending' : 'confirmed';
  const token = randomBytes(16).toString('hex');
  const time = ts();
  const note = (input.note ?? '').trim().slice(0, 300) || null;

  // One transaction, with an advisory lock per branch and day: two guests
  // reaching for the last seats of the same slot take their turn, so the
  // capacity check cannot be beaten by a second request arriving mid-check.
  return withTransaction(async (tx) => {
    await mutate(tx, 'select pg_advisory_xact_lock(hashtext(?::text))', [
      `booking:${input.branch_id}:${input.booking_date}`,
    ]);

    const rows = await selectAll<Record<string, unknown>>(
      tx,
      `select booking_time, party_size, duration_min, status from bookings
        where merchant_id = ? and branch_id = ? and booking_date = ? and status in ('pending', 'confirmed', 'seated')`,
      [merchantId, input.branch_id, input.booking_date]
    );
    const load = rows.map((row) => ({
      time: String(row.booking_time),
      party: Number(row.party_size),
      duration: Number(row.duration_min),
      status: String(row.status),
    }));
    const open = freeSlots({
      slots,
      load,
      capacity: rules.capacity,
      turnMinutes: rules.turnMinutes,
      party,
      opensAt,
      notBeforeMinutes: notBefore,
    });
    if (!open.includes(input.booking_time)) throw new RepoError('bookings.slotFull');

    const mine = await selectOne<{ n: number }>(
      tx,
      `select count(*) as n from bookings
        where merchant_id = ? and customer_phone = ? and booking_date = ? and status in ('pending', 'confirmed', 'seated')`,
      [merchantId, phone, input.booking_date]
    );
    if (Number(mine?.n ?? 0) >= MAX_BOOKINGS_PER_PHONE) throw new RepoError('bookings.tooManyForPhone');

    // a short code the guest can read out; it is unique inside the shop
    let reference = bookingReference((size) => randomBytes(size));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const taken = await selectOne(tx, 'select id from bookings where merchant_id = ? and reference = ?', [
        merchantId,
        reference,
      ]);
      if (!taken) break;
      reference = bookingReference((size) => randomBytes(size));
    }

    const id = newId();
    await mutate(
      tx,
      `insert into bookings (id, merchant_id, branch_id, reference, token, booking_date, booking_time, party_size,
                             duration_min, customer_name, customer_phone, customer_email, note, status, source,
                             created_at, updated_at, status_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', ?, ?, ?)`,
      [
        id,
        merchantId,
        input.branch_id,
        reference,
        token,
        input.booking_date,
        input.booking_time,
        party,
        rules.turnMinutes,
        name,
        phone,
        email || null,
        note,
        initialStatus,
        time,
        time,
        time,
      ]
    );
    return { id, reference, token, status: initialStatus };
  });
}

/** One day of bookings for the dashboard; a cashier only ever sees their branch. */
export async function listBookingsForDay(merchantId: string, day: string, branchId?: string | null): Promise<Booking[]> {
  const rows = await all<Record<string, unknown>>(
    `select b.*, br.name as branch_name
       from bookings b join branches br on br.id = b.branch_id
      where b.merchant_id = ? and b.booking_date = ? ${branchId ? 'and b.branch_id = ?' : ''}
      order by b.booking_time asc, b.created_at asc`,
    branchId ? [merchantId, day, branchId] : [merchantId, day]
  );
  return rows.map(mapBooking);
}

/**
 * The guest's own booking. The page is opened with the token from the
 * confirmation link, so nobody can walk through other people's bookings by
 * changing a number in the address.
 */
export async function getPublicBooking(rawSlug: string, token: string): Promise<Booking | null> {
  const slug = decodeSlug(rawSlug);
  if (!slug || !/^[a-f0-9]{32}$/i.test(token)) return null;
  const row = await one<Record<string, unknown>>(
    `select b.*, br.name as branch_name
       from bookings b
       join branches br on br.id = b.branch_id
      where br.menu_slug = ? and br.is_active = 1 and b.token = ?`,
    [slug, token]
  );
  return row ? mapBooking(row) : null;
}

/** Moves a booking along the shop's own list. Cashiers are pinned to their branch. */
export async function setBookingStatus(
  merchantId: string,
  id: string,
  status: BookingStatus,
  branchScope?: string | null
): Promise<void> {
  if (!BOOKING_STATUSES.includes(status)) return;
  const time = ts();
  await run(
    `update bookings set status = ?, status_at = ?, updated_at = ?
      where id = ? and merchant_id = ? ${branchScope ? 'and branch_id = ?' : ''}`,
    branchScope ? [status, time, time, id, merchantId, branchScope] : [status, time, time, id, merchantId]
  );
}

/**
 * What became of the guest's confirmation email. Written after the booking is
 * already saved, so a mail failure leaves a note on the row and nothing else.
 */
export async function markBookingEmail(
  merchantId: string,
  id: string,
  sent: boolean,
  error?: string | null
): Promise<void> {
  if (sent) {
    await run('update bookings set email_sent_at = ?, email_error = null where id = ? and merchant_id = ?', [
      ts(),
      id,
      merchantId,
    ]);
    return;
  }
  await run('update bookings set email_error = ? where id = ? and merchant_id = ?', [
    (error ?? 'failed').slice(0, 300),
    id,
    merchantId,
  ]);
}
