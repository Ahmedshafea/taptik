import { randomBytes } from 'node:crypto';
import { all, newId, one, run, unscoped } from '../db';
import type { Branch } from '../types';
import { branchBlockReason } from '../billing/entitlements';
import { cleanMenuSlug, isLegacySlug, isMenuSlug, makeSlug } from '../slug';
import { RepoError, mapBranch, ts } from './core';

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
export async function newBranchMenuSlug(merchantId: string, input: { name: string; code: string | null }): Promise<string> {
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
  input: { name: string; city: string | null; address: string | null; phone: string | null; address_en?: string | null }
): Promise<void> {
  await run(
    'update branches set name = ?, city = ?, address = ?, address_en = ?, phone = ?, updated_at = ? where id = ? and merchant_id = ?',
    [input.name, input.city, input.address, input.address_en ?? null, input.phone, ts(), branchId, merchantId]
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
