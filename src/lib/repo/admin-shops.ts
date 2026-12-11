import { all, newId, one, run } from '../db';
import type { Merchant } from '../types';
import { newBranchMenuSlug } from './branches';
import { RepoError, mapMerchant, ts } from './core';
import { sessionKey } from './users';
import { releaseMedia } from '../uploads';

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
  // the shop's pictures (logo, cover, card logos, menu photos), deleted from storage once the rows are gone
  const pictures = await all<{ url: string | null }>(
    `select logo_url as url from merchants where id = ?
     union all select app_settings from merchants where id = ?
     union all select logo_url from programs where merchant_id = ?
     union all select image_url from menu_items where merchant_id = ?`,
    [merchantId, merchantId, merchantId, merchantId]
  );
  const urls = new Set<string>();
  for (const { url } of pictures) for (const match of String(url ?? '').matchAll(/\/api\/media\/[A-Za-z0-9._-]+/g)) urls.add(match[0]);

  // money really collected stays in the platform's payments statement, under the shop's name;
  // waiting, failed and test payments go with the shop
  await run(
    `delete from payments where merchant_id = ? and not (status = 'paid' and provider in ('paymob', 'manual'))`,
    [merchantId]
  );
  await run('update payments set merchant_name = (select name from merchants where id = ?) where merchant_id = ?', [merchantId, merchantId]);
  await run('delete from merchants where id = ?', [merchantId]);
  for (const { user_id } of users) {
    await run('delete from users where id = ? and not exists (select 1 from staff where user_id = ?)', [user_id, user_id]);
  }
  // kept when another shop or a platform setting still uses the same picture
  for (const url of urls) await releaseMedia(url);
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
