import { all, newId, one, run } from '../db';
import type { MenuOffer } from '../offers';
import { RepoError, ts } from './core';

export interface OfferRow extends MenuOffer {
  is_active: boolean;
  created_at: string;
}

export interface OfferInput {
  name_ar: string;
  name_en: string | null;
  kind: 'percent' | 'amount';
  value: number;
  scope: 'all' | 'sections' | 'items';
  section_ids: string[];
  item_ids: string[];
  starts_on: string | null;
  ends_on: string | null;
  daily_from: string | null;
  daily_to: string | null;
  is_active: boolean;
}

async function load(merchantId: string, activeOnly: boolean): Promise<OfferRow[]> {
  const [rows, targets] = await Promise.all([
    all<Record<string, unknown>>(
      `select * from offers where merchant_id = ? ${activeOnly ? 'and is_active = 1' : ''} order by sort_order asc, created_at desc`,
      [merchantId]
    ),
    all<Record<string, unknown>>('select offer_id, item_id, section_id from offer_targets where merchant_id = ?', [merchantId]),
  ]);
  return rows.map((row) => {
    const id = String(row.id);
    const mine = targets.filter((target) => String(target.offer_id) === id);
    return {
      id,
      name_ar: String(row.name_ar),
      name_en: (row.name_en as string) ?? null,
      kind: row.kind === 'amount' ? 'amount' : 'percent',
      value: Number(row.value ?? 0),
      scope: row.scope === 'sections' ? 'sections' : row.scope === 'items' ? 'items' : 'all',
      section_ids: mine.filter((target) => target.section_id).map((target) => String(target.section_id)),
      item_ids: mine.filter((target) => target.item_id).map((target) => String(target.item_id)),
      starts_on: (row.starts_on as string) || null,
      ends_on: (row.ends_on as string) || null,
      daily_from: (row.daily_from as string) || null,
      daily_to: (row.daily_to as string) || null,
      is_active: Number(row.is_active ?? 1) === 1,
      created_at: String(row.created_at),
    };
  });
}

/** Every offer, for the owner's offers page. */
export function listOffers(merchantId: string): Promise<OfferRow[]> {
  return load(merchantId, false);
}

/** The switched-on offers, for the guest menu and order pricing (dates and hours are checked with the shop's clock). */
export async function activeOffers(merchantId: string): Promise<MenuOffer[]> {
  return (await load(merchantId, true)).map(({ is_active: _active, created_at: _created, ...offer }) => offer);
}

async function saveTargets(merchantId: string, offerId: string, input: OfferInput) {
  await run('delete from offer_targets where offer_id = ? and merchant_id = ?', [offerId, merchantId]);
  if (input.scope === 'sections' && input.section_ids.length) {
    const ids = (await all<{ id: string }>(
      `select id from menu_sections where merchant_id = ? and id in (${input.section_ids.map(() => '?').join(',')})`,
      [merchantId, ...input.section_ids]
    )).map((row) => row.id);
    for (const id of ids) await run('insert into offer_targets (id, merchant_id, offer_id, item_id, section_id) values (?, ?, ?, null, ?)', [newId(), merchantId, offerId, id]);
  }
  if (input.scope === 'items' && input.item_ids.length) {
    const ids = (await all<{ id: string }>(
      `select id from menu_items where merchant_id = ? and id in (${input.item_ids.map(() => '?').join(',')})`,
      [merchantId, ...input.item_ids]
    )).map((row) => row.id);
    for (const id of ids) await run('insert into offer_targets (id, merchant_id, offer_id, item_id, section_id) values (?, ?, ?, ?, null)', [newId(), merchantId, offerId, id]);
  }
}

export async function createOffer(merchantId: string, input: OfferInput): Promise<string> {
  const id = newId();
  const time = ts();
  await run(
    `insert into offers (id, merchant_id, name_ar, name_en, kind, value, scope, starts_on, ends_on, daily_from, daily_to, is_active, sort_order, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [id, merchantId, input.name_ar, input.name_en, input.kind, input.value, input.scope, input.starts_on, input.ends_on, input.daily_from, input.daily_to, input.is_active ? 1 : 0, time, time]
  );
  await saveTargets(merchantId, id, input);
  return id;
}

export async function updateOffer(merchantId: string, offerId: string, input: OfferInput): Promise<void> {
  const owns = await one<{ id: string }>('select id from offers where id = ? and merchant_id = ?', [offerId, merchantId]);
  if (!owns) throw new RepoError('offers.missing');
  await run(
    `update offers set name_ar = ?, name_en = ?, kind = ?, value = ?, scope = ?, starts_on = ?, ends_on = ?, daily_from = ?, daily_to = ?,
            is_active = ?, updated_at = ? where id = ? and merchant_id = ?`,
    [input.name_ar, input.name_en, input.kind, input.value, input.scope, input.starts_on, input.ends_on, input.daily_from, input.daily_to, input.is_active ? 1 : 0, ts(), offerId, merchantId]
  );
  await saveTargets(merchantId, offerId, input);
}

export async function setOfferActive(merchantId: string, offerId: string, active: boolean): Promise<void> {
  await run('update offers set is_active = ?, updated_at = ? where id = ? and merchant_id = ?', [active ? 1 : 0, ts(), offerId, merchantId]);
}

export async function deleteOffer(merchantId: string, offerId: string): Promise<void> {
  await run('delete from offers where id = ? and merchant_id = ?', [offerId, merchantId]);
}
