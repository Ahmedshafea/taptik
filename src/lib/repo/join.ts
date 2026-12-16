import { envAppUrl } from '@/lib/app-url';
import { mutate, newId, one, run, withTransaction } from '../db';
import type { Card, Customer, Merchant, Program, ProgramReward } from '../types';
import { overLimit } from '../billing/entitlements';
import { decodeSlug, joinPath } from '../slug';
import { isValidPhone } from '../phone';
import { insertCardTx, isUniqueViolation } from './cards';
import { RepoError, mapCard, mapCustomer, mapMerchant, mapProgram, ts } from './core';
import { findCustomerByPhone } from './customers';
import { getMerchant } from './merchants';
import { getPublicOrder } from './orders';
import { getPlatformSetting } from './platform';
import { listProgramRewards } from './programs';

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
  // the platform admin's setting wins; otherwise the environment rule (app-url.ts)
  const configured = (await getPlatformSetting('app_url'))?.trim();
  return configured ? configured.replace(/\/+$/, '') : envAppUrl();
}

export async function joinUrlFor(slug: string | null): Promise<string> {
  const base = await getAppBaseUrl();
  return `${base}${joinPath(slug)}`;
}

/**
 * Guests cancel their own order the way delivery apps allow it: only while it is
 * still new (the shop hasn't started on it) and within the first minutes. After
 * that, cancelling goes through the shop.
 */
export const GUEST_CANCEL_MINUTES = 5;
export const GUEST_CANCEL_REASONS = ['wrong', 'change', 'late', 'other'] as const;

export function guestCanCancel(order: { status: string; created_at: string }, now = Date.now()): boolean {
  return order.status === 'new' && Date.parse(order.created_at) > now - GUEST_CANCEL_MINUTES * 60_000;
}

/** Minutes the guest still has to cancel, rounded up; 0 when the window is over. */
export function guestCancelMinutesLeft(order: { status: string; created_at: string }, now = Date.now()): number {
  if (order.status !== 'new') return 0;
  return Math.max(0, Math.ceil((Date.parse(order.created_at) + GUEST_CANCEL_MINUTES * 60_000 - now) / 60_000));
}

export async function cancelOrderByGuest(
  rawSlug: string,
  trackingToken: string,
  reason: string
): Promise<{ orderId: string; merchantId: string; orderNumber: number } | null> {
  const order = await getPublicOrder(rawSlug, trackingToken);
  if (!order || !guestCanCancel(order)) return null;
  // the same rule again in the statement, so a shop that just accepted it wins
  const row = await one<{ id: string; merchant_id: string; order_number: number }>(
    `update orders set status = 'cancelled', updated_at = ?
      where id = ? and status = 'new' and created_at > ?
      returning id, merchant_id, order_number`,
    [ts(), order.id, new Date(Date.now() - GUEST_CANCEL_MINUTES * 60_000).toISOString()]
  );
  if (!row) return null;
  const why: Record<string, string> = { wrong: 'طلب غلط', change: 'هيغيّر الطلب', late: 'الطلب اتأخر', other: 'سبب تاني' };
  await run(
    `insert into alerts (id, merchant_id, type, title, body, severity, audience, is_read, dedupe_key, created_at)
     values (?, ?, 'system', ?, ?, 'info', 'all', 0, ?, ?)
     on conflict do nothing`,
    [
      newId(),
      row.merchant_id,
      `العميل لغى الطلب رقم ${row.order_number}`,
      `${order.customer_name ? `${order.customer_name} ` : 'العميل '}لغى الطلب رقم ${row.order_number} من صفحة الطلب خلال أول ${GUEST_CANCEL_MINUTES} دقايق${why[reason] ? ` (السبب: ${why[reason]})` : ''}.`,
      `guest-cancel:${row.id}`,
      ts(),
    ]
  );
  return { orderId: row.id, merchantId: row.merchant_id, orderNumber: Number(row.order_number) };
}
