import { mutate, newId, nowIso, one, run, selectOne, withTransaction, type Tx } from './db';
import { cashierBlockReason, featureBlockReason } from './billing/entitlements';
import { isUniqueViolation } from './repo/cards';

/**
 * Loyalty from menu orders.
 *
 * When an order is served, the guest's loyalty card in the shop's active
 * program (found by the order's phone key, see db/postgres/0033) earns from it:
 * one stamp, or points for what was paid without the delivery fee, capped at
 * the program's largest invoice. One earn per order (a unique index), and a
 * program can switch it off (programs.earn_from_orders).
 *
 * A reversal takes an earn back (an order cancelled after it earned, or the
 * "take back" button): a refund row for the same stamps or points. If some were
 * already spent, the balance stops at zero, the shortfall is written on the
 * refund and the owner gets an alert. One reversal per earn.
 */

type Outcome = { done: boolean; reason?: string; cardId?: string };

async function queueWallet(db: Tx, merchantId: string, cardId: string, reason: string) {
  await mutate(
    db,
    `insert into wallet_sync_queue (id, merchant_id, card_id, platform, reason, status, created_at)
     values (?, ?, ?, 'google', ?, 'queued', ?)`,
    [newId(), merchantId, cardId, reason, nowIso()]
  );
}

export async function earnFromOrder(merchantId: string, orderId: string, staffId: string | null): Promise<Outcome> {
  if (await featureBlockReason(merchantId, 'loyalty')) return { done: false, reason: 'plan' };
  if (await cashierBlockReason(merchantId)) return { done: false, reason: 'subscription' };
  try {
    return await withTransaction(async (db) => {
      const order = await selectOne<{
        id: string;
        order_number: number;
        status: string;
        customer_key: string | null;
        total: number;
        delivery_fee: number | null;
        branch_id: string | null;
      }>(
        db,
        `select id, order_number, status, customer_key, total, delivery_fee, branch_id
           from orders where id = ? and merchant_id = ? for update`,
        [orderId, merchantId]
      );
      if (!order || order.status !== 'served' || !order.customer_key) return { done: false, reason: 'no_customer' };
      if (await selectOne(db, `select id from transactions where merchant_id = ? and order_id = ? and type = 'earn'`, [merchantId, orderId])) {
        return { done: false, reason: 'already' };
      }

      const program = await selectOne<{
        id: string;
        type: string;
        currency_per_point: number;
        points_per_currency: number;
        max_invoice_amount: number | null;
        welcome_points: number;
      }>(
        db,
        `select id, type, currency_per_point, points_per_currency, max_invoice_amount, welcome_points
           from programs where merchant_id = ? and is_active = 1 and earn_from_orders = 1
          order by created_at asc limit 1`,
        [merchantId]
      );
      if (!program) return { done: false, reason: 'no_program' };

      const card = await selectOne<{ id: string; customer_id: string; points: number; stamps: number; welcome_granted: number }>(
        db,
        `select c.id, c.customer_id, c.points, c.stamps, c.welcome_granted
           from cards c join customers cu on cu.id = c.customer_id and cu.merchant_id = c.merchant_id
          where c.merchant_id = ? and c.program_id = ? and c.status = 'active' and cu.phone_key = ?
          order by c.created_at asc limit 1
          for update of c`,
        [merchantId, program.id, order.customer_key]
      );
      if (!card) return { done: false, reason: 'no_card' };

      // what was paid for the food: the delivery fee earns nothing; the program's cap applies
      let amount = Math.max(0, Number(order.total) - Number(order.delivery_fee ?? 0));
      if (program.max_invoice_amount !== null && Number(program.max_invoice_amount) > 0) {
        amount = Math.min(amount, Number(program.max_invoice_amount));
      }
      const isStamps = program.type === 'stamps';
      let points = 0;
      const stamps = isStamps ? 1 : 0;
      if (!isStamps) {
        const per = Number(program.currency_per_point) > 0 ? Number(program.currency_per_point) : 1 / Math.max(Number(program.points_per_currency) || 1, 1e-9);
        points = Math.floor(amount / per);
      }
      const welcome = !card.welcome_granted && Number(program.welcome_points) > 0 ? Number(program.welcome_points) : 0;
      if (points + welcome + stamps === 0) return { done: false, reason: 'too_small' };

      const time = nowIso();
      const newPoints = Number(card.points) + points + welcome;
      const newStamps = Number(card.stamps) + stamps;
      await mutate(
        db,
        `insert into transactions (id, merchant_id, card_id, branch_id, staff_id, type, amount, points, stamps,
                                   note, order_id, created_at, points_after, stamps_after)
         values (?, ?, ?, ?, ?, 'earn', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), merchantId, card.id, order.branch_id, staffId, amount, points + welcome, stamps,
          `طلب #${order.order_number}`, orderId, time, newPoints, newStamps]
      );
      await mutate(
        db,
        `update cards set points = ?, stamps = ?, balance = balance + ?, welcome_granted = 1, last_visit_at = ?, updated_at = ?
          where id = ? and merchant_id = ?`,
        [newPoints, newStamps, amount, time, time, card.id, merchantId]
      );
      await mutate(
        db,
        'update customers set total_visits = total_visits + 1, total_spent = total_spent + ?, updated_at = ? where id = ? and merchant_id = ?',
        [amount, time, card.customer_id, merchantId]
      );
      await queueWallet(db, merchantId, card.id, 'earn');
      return { done: true, cardId: card.id };
    });
  } catch (error) {
    // the same order served twice at once: the other one earned it
    if (isUniqueViolation(error)) return { done: false, reason: 'already' };
    throw error;
  }
}

export type ReverseOutcome = { done: boolean; reason?: string; shortfall?: number };

/** Takes back one earn. `reason` goes on the refund row. */
export async function reverseTransaction(
  merchantId: string,
  transactionId: string,
  staffId: string | null,
  reason: string
): Promise<ReverseOutcome> {
  let alert: { cardId: string; customerId: string; customer: string; shortfall: number; unit: string } | null = null;
  let outcome: ReverseOutcome;
  try {
    outcome = await withTransaction(async (db) => {
      const earn = await selectOne<{ id: string; card_id: string; type: string; points: number; stamps: number; amount: number; branch_id: string | null }>(
        db,
        'select id, card_id, type, points, stamps, amount, branch_id from transactions where id = ? and merchant_id = ? for update',
        [transactionId, merchantId]
      );
      if (!earn || earn.type !== 'earn') return { done: false, reason: 'not_earn' };
      if (await selectOne(db, 'select id from transactions where reverses_id = ?', [earn.id])) return { done: false, reason: 'already' };

      const card = await selectOne<{ id: string; customer_id: string; points: number; stamps: number; customer_name: string }>(
        db,
        `select c.id, c.customer_id, c.points, c.stamps, cu.full_name as customer_name
           from cards c join customers cu on cu.id = c.customer_id and cu.merchant_id = c.merchant_id
          where c.id = ? and c.merchant_id = ? for update of c`,
        [earn.card_id, merchantId]
      );
      if (!card) return { done: false, reason: 'no_card' };

      // what was already spent cannot come back: the balance stops at zero
      const takePoints = Math.min(Number(earn.points), Math.max(0, Number(card.points)));
      const takeStamps = Math.min(Number(earn.stamps), Math.max(0, Number(card.stamps)));
      const shortfall = Number(earn.points) - takePoints + (Number(earn.stamps) - takeStamps);
      const unit = Number(earn.stamps) > 0 ? 'stamps' : 'points';
      const time = nowIso();
      const newPoints = Number(card.points) - takePoints;
      const newStamps = Number(card.stamps) - takeStamps;
      const note = shortfall > 0 ? `${reason} (ما اترجعش ${shortfall} لأنه اتصرف قبل كده)` : reason;
      await mutate(
        db,
        `insert into transactions (id, merchant_id, card_id, branch_id, staff_id, type, amount, points, stamps,
                                   note, reverses_id, created_at, points_after, stamps_after)
         values (?, ?, ?, ?, ?, 'refund', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), merchantId, card.id, earn.branch_id, staffId, -Number(earn.amount), -takePoints, -takeStamps,
          note, earn.id, time, newPoints, newStamps]
      );
      await mutate(
        db,
        `update cards set points = ?, stamps = ?, balance = greatest(balance - ?, 0), updated_at = ? where id = ? and merchant_id = ?`,
        [newPoints, newStamps, Number(earn.amount), time, card.id, merchantId]
      );
      await mutate(
        db,
        `update customers set total_visits = greatest(total_visits - 1, 0), total_spent = greatest(total_spent - ?, 0), updated_at = ?
          where id = ? and merchant_id = ?`,
        [Number(earn.amount), time, card.customer_id, merchantId]
      );
      await queueWallet(db, merchantId, card.id, 'refund');
      if (shortfall > 0) alert = { cardId: card.id, customerId: card.customer_id, customer: card.customer_name, shortfall, unit };
      return { done: true, shortfall };
    });
  } catch (error) {
    if (isUniqueViolation(error)) return { done: false, reason: 'already' };
    throw error;
  }

  const shortfallAlert = alert as { cardId: string; customerId: string; customer: string; shortfall: number; unit: string } | null;
  if (shortfallAlert) {
    const what = shortfallAlert.unit === 'stamps' ? `${shortfallAlert.shortfall} ختم` : `${shortfallAlert.shortfall} نقطة`;
    await run(
      `insert into alerts (id, merchant_id, type, title, body, severity, audience, is_read, dedupe_key,
                           related_card_id, related_customer_id, created_at)
       values (?, ?, 'system', ?, ?, 'warning', 'all', 0, ?, ?, ?, ?)
       on conflict do nothing`,
      [
        newId(),
        merchantId,
        `${shortfallAlert.customer}: ${what} ما اترجعوش`,
        `اترجعت عملية إضافة، بس العميل كان صرف جزء منها قبل كده، فالرصيد وقف عند صفر و${what} ما اترجعوش. لو عايز تعدّل، استخدم تعديل الرصيد من شاشة الكاشير.`,
        `refund-shortfall:${transactionId}`,
        shortfallAlert.cardId,
        shortfallAlert.customerId,
        nowIso(),
      ]
    );
  }
  return outcome;
}

/** The order was cancelled after it earned: its earn is taken back. */
export async function reverseOrderEarn(merchantId: string, orderId: string, staffId: string | null): Promise<ReverseOutcome> {
  const earn = await one<{ id: string; note: string | null }>(
    `select t.id, t.note from transactions t
      where t.merchant_id = ? and t.order_id = ? and t.type = 'earn'
        and not exists (select 1 from transactions r where r.reverses_id = t.id)`,
    [merchantId, orderId]
  );
  if (!earn) return { done: false, reason: 'none' };
  return reverseTransaction(merchantId, earn.id, staffId, `${earn.note ?? 'الطلب'} اتلغى`);
}

export interface OrderLoyalty {
  kind: 'stamps' | 'points';
  added: number;
  /** Stamps: how many the card has now; points: the balance now. */
  now: number;
  /** Stamps only: how many make the reward. */
  goal: number | null;
}

/** What this order earned, for the guest's order page. Nothing once taken back. */
export async function getOrderLoyalty(merchantId: string, orderId: string): Promise<OrderLoyalty | null> {
  const row = await one<{ points: number; stamps: number; card_points: number; card_stamps: number; type: string; stamps_required: number | null }>(
    `select t.points, t.stamps, c.points as card_points, c.stamps as card_stamps, p.type, p.stamps_required
       from transactions t
       join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
       join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
      where t.merchant_id = ? and t.order_id = ? and t.type = 'earn'
        and not exists (select 1 from transactions r where r.reverses_id = t.id)
      limit 1`,
    [merchantId, orderId]
  );
  if (!row) return null;
  if (row.type === 'stamps') {
    return { kind: 'stamps', added: Number(row.stamps), now: Number(row.card_stamps), goal: row.stamps_required ? Number(row.stamps_required) : null };
  }
  return { kind: 'points', added: Number(row.points), now: Number(row.card_points), goal: null };
}
