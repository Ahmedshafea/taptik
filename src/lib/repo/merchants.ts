import { clampDays } from '../billing/trial';
import { all, mutate, newId, one, run, selectOne, withTransaction, write, type Tx } from '../db';
import type { Merchant, Role, Staff } from '../types';
import { overLimit } from '../billing/entitlements';
import { makeSlug } from '../slug';
import { isValidTimeZone, timeZoneForCountry } from '../timezone';
import { RepoError, mapMerchant, mapStaff, ts } from './core';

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
  return (await insertShop({ ...input, owner: { userId: input.userId } })).merchantId;
}

/**
 * A shop made by the platform's support for an owner who has no account yet: the
 * owner is an invited member, and sets the password from the invite email.
 */
export async function createMerchantWithInvite(input: {
  email: string;
  name: string;
  country: string;
  currency: string;
  fullName: string | null;
  phone?: string | null;
  slug?: string | null;
  planId?: string | null;
  trialDays?: number;
}): Promise<{ merchantId: string; inviteToken: string }> {
  const email = input.email.trim().toLowerCase();
  if (await one('select 1 from users where lower(email) = ?', [email])) throw new RepoError('email_has_account');
  if (await one("select 1 from staff where lower(email) = ? and status in ('invited', 'active')", [email])) throw new RepoError('email_has_account');
  const inviteToken = newId();
  const { merchantId } = await insertShop({ ...input, email, owner: { inviteToken } });
  return { merchantId, inviteToken };
}

async function insertShop(input: {
  email: string;
  name: string;
  country: string;
  currency: string;
  fullName: string | null;
  phone?: string | null;
  slug?: string | null;
  planId?: string | null;
  trialDays?: number;
  owner: { userId: string } | { inviteToken: string };
}): Promise<{ merchantId: string }> {
  const ownerUserId = 'userId' in input.owner ? input.owner.userId : null;
  const inviteToken = 'inviteToken' in input.owner ? input.owner.inviteToken : null;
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
    ownerUserId !== null && configuredAdmin.length > 0 && input.email.trim().toLowerCase() === configuredAdmin;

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
      // an owner with an account is active at once; one made by support is invited
      sql: `insert into staff (id, merchant_id, user_id, email, full_name, phone, role, status, is_platform_admin,
                               invite_token, invited_at, accepted_at, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, 'owner', ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        staffId,
        merchantId,
        ownerUserId,
        input.email,
        input.fullName,
        input.phone?.trim() || null,
        ownerUserId ? 'active' : 'invited',
        isPlatformAdmin ? 1 : 0,
        inviteToken ?? newId(),
        time,
        ownerUserId ? time : null,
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

  return { merchantId };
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

/**
 * Every change that can take away an owner (a new role, disabling, deleting) goes
 * through here: under a per-shop lock, it is refused when it would leave the shop
 * with no active owner, so two owners demoting each other at once cannot both win.
 * Returns false when refused.
 */
async function changeStaffKeepingAnOwner(
  merchantId: string,
  staffId: string,
  removesOwner: boolean,
  change: (tx: Tx) => Promise<void>
): Promise<boolean> {
  return withTransaction(async (tx) => {
    await mutate(tx, 'select pg_advisory_xact_lock(hashtext(?::text))', [`staff-owners:${merchantId}`]);
    const target = await selectOne<{ role: string; status: string }>(tx, 'select role, status from staff where id = ? and merchant_id = ?', [
      staffId,
      merchantId,
    ]);
    if (!target) return true;
    if (removesOwner && target.role === 'owner' && target.status === 'active') {
      const others = await selectOne<{ n: number }>(
        tx,
        "select count(*) as n from staff where merchant_id = ? and id <> ? and role = 'owner' and status = 'active'",
        [merchantId, staffId]
      );
      if (Number(others?.n ?? 0) === 0) return false;
    }
    await change(tx);
    return true;
  });
}

export async function updateStaffRole(merchantId: string, staffId: string, role: Role): Promise<boolean> {
  return changeStaffKeepingAnOwner(merchantId, staffId, role !== 'owner', (tx) =>
    mutate(tx, 'update staff set role = ?, updated_at = ? where id = ? and merchant_id = ?', [role, ts(), staffId, merchantId])
  );
}

export async function setStaffStatus(merchantId: string, staffId: string, status: 'active' | 'disabled'): Promise<boolean> {
  return changeStaffKeepingAnOwner(merchantId, staffId, status === 'disabled', (tx) =>
    mutate(tx, 'update staff set status = ?, updated_at = ? where id = ? and merchant_id = ?', [status, ts(), staffId, merchantId])
  );
}

export async function deleteStaff(merchantId: string, staffId: string): Promise<boolean> {
  return changeStaffKeepingAnOwner(merchantId, staffId, true, (tx) =>
    mutate(tx, 'delete from staff where id = ? and merchant_id = ?', [staffId, merchantId])
  );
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
