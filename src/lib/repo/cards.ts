import { randomBytes } from 'node:crypto';
import { all, mutate, newId, one, selectOne, withTransaction, type Tx } from '../db';
import type { Card, Transaction } from '../types';
import { RepoError, bool, mapCard, ts } from './core';
import { startOfLocalDay } from './orders';
import { getActiveProgram, getProgramById } from './programs';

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

export function randomCardCode(): string {
  return randomBytes(24).toString('hex');
}

export function randomCardNumber(): string {
  // 12 hex characters (48 bits): collisions stay negligible across all shops.
  // Older cards keep their short numbers.
  return `LY-${randomBytes(6).toString('hex').toUpperCase()}`;
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

/**
 * Inserts a card and its wallet-queue row inside the caller's transaction.
 * A card-number clash is retried with a new number (never seen in practice).
 */
export async function insertCardTx(tx: Tx, merchantId: string, customerId: string, programId: string, time: string): Promise<string> {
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
