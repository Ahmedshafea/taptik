import { all, mutate, newId, nowIso, one, selectAll, selectOne, withTransaction, type Tx } from './db';
import { featureBlockReason } from './billing/entitlements';
import { givesColumns, givesFromRow, type RewardGives } from './reward-gives';
import { getAppSettings } from './repo/alerts';

/**
 * A guest uses a loyalty reward while ordering, from the phone their card is saved on.
 * The reward is held on the order (its points or stamps can't be spent twice), taken off
 * the card when the order is served, and let go if the order is cancelled.
 */

export interface RewardChoice {
  /** 'program' for the program's own reward, else the program_rewards id */
  ref: string;
  title: string;
  cost: number;
  unit: 'points' | 'stamps';
  gives: Exclude<RewardGives, null>;
  enough: boolean;
}

export interface CardRewards {
  cardId: string;
  customerName: string;
  unit: 'points' | 'stamps';
  /** the card's balance with the rewards held on open orders taken away */
  available: number;
  rewards: RewardChoice[];
}

/** Points and stamps held by this card's open orders. */
export async function heldOnCard(cardId: string, db?: Tx): Promise<{ points: number; stamps: number }> {
  const sql = `select coalesce(sum(reward_points), 0) as points, coalesce(sum(reward_stamps), 0) as stamps
                 from orders where reward_card_id = ? and reward_status = 'held'`;
  const row = db ? await selectOne<{ points: number; stamps: number }>(db, sql, [cardId]) : await one<{ points: number; stamps: number }>(sql, [cardId]);
  return { points: Number(row?.points ?? 0), stamps: Number(row?.stamps ?? 0) };
}

interface CardRow {
  id: string;
  merchant_id: string;
  status: string;
  points: number;
  stamps: number;
  customer_name: string;
  program_id: string;
}

async function loadChoices(card: CardRow, held: { points: number; stamps: number }, read: <T>(sql: string, params: unknown[]) => Promise<T[]>) {
  const [program] = await read<Record<string, unknown>>(
    'select id, type, is_active, stamps_required, reward_title, reward_cost_points, reward_kind, reward_item_id, reward_section_id, reward_value from programs where id = ? and merchant_id = ?',
    [card.program_id, card.merchant_id]
  );
  if (!program || Number(program.is_active) !== 1) return null;
  const unit: 'points' | 'stamps' = program.type === 'stamps' ? 'stamps' : 'points';
  const available = unit === 'stamps' ? Number(card.stamps) - held.stamps : Number(card.points) - held.points;
  const choices: RewardChoice[] = [];
  const add = (ref: string, title: string, cost: number, gives: RewardGives) => {
    if (!gives || cost <= 0) return;
    choices.push({ ref, title, cost, unit, gives, enough: available >= cost });
  };
  if (unit === 'stamps') {
    add('program', String(program.reward_title ?? ''), Number(program.stamps_required ?? 0), givesFromRow(program));
  } else {
    const rows = await read<Record<string, unknown>>(
      `select id, title, cost_points, reward_kind, reward_item_id, reward_section_id, reward_value
         from program_rewards where merchant_id = ? and program_id = ? and is_active = 1 order by cost_points asc, sort_order asc`,
      [card.merchant_id, card.program_id]
    );
    if (rows.length) for (const row of rows) add(String(row.id), String(row.title), Number(row.cost_points), givesFromRow(row));
    else add('program', String(program.reward_title ?? ''), Number(program.reward_cost_points ?? 0), givesFromRow(program));
  }
  return { unit, available: Math.max(0, available), choices };
}

/**
 * The rewards a saved card can use on this shop's menu now. Null when the card is not
 * this shop's, loyalty is off, or the shop keeps rewards at the cashier.
 */
export async function rewardsForCard(merchantId: string, cardCode: string): Promise<CardRewards | null> {
  const code = (cardCode ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(code)) return null;
  if (await featureBlockReason(merchantId, 'loyalty')) return null;
  if ((await getAppSettings(merchantId)).menu.rewardsAtOrder === false) return null;
  const card = await one<CardRow>(
    `select c.id, c.merchant_id, c.status, c.points, c.stamps, c.program_id, cu.full_name as customer_name
       from cards c join customers cu on cu.id = c.customer_id
      where lower(c.card_code) = ? and c.merchant_id = ?`,
    [code, merchantId]
  );
  if (!card || card.status !== 'active') return null;
  const loaded = await loadChoices(card, await heldOnCard(card.id), (sql, params) => all(sql, params as never));
  if (!loaded || loaded.choices.length === 0) return null;
  return { cardId: card.id, customerName: card.customer_name, unit: loaded.unit, available: loaded.available, rewards: loaded.choices };
}

export class RewardRefused extends Error {}

/**
 * Inside the order's transaction: checks the card and the reward again, with the card
 * locked so two orders can't hold the same points, and writes the reward on the order.
 */
export async function holdReward(tx: Tx, merchantId: string, orderId: string, request: { cardCode: string; ref: string }): Promise<void> {
  const code = (request.cardCode ?? '').trim().toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(code)) throw new RewardRefused('reward_card');
  if ((await getAppSettings(merchantId)).menu.rewardsAtOrder === false) throw new RewardRefused('reward_off');
  if (await featureBlockReason(merchantId, 'loyalty')) throw new RewardRefused('reward_off');
  const card = await selectOne<CardRow>(
    tx,
    `select c.id, c.merchant_id, c.status, c.points, c.stamps, c.program_id, cu.full_name as customer_name
       from cards c join customers cu on cu.id = c.customer_id
      where lower(c.card_code) = ? and c.merchant_id = ? for update of c`,
    [code, merchantId]
  );
  if (!card || card.status !== 'active') throw new RewardRefused('reward_card');
  const loaded = await loadChoices(card, await heldOnCard(card.id, tx), (sql, params) => selectAll(tx, sql, params as never));
  const choice = loaded?.choices.find((entry) => entry.ref === request.ref);
  if (!choice) throw new RewardRefused('reward_gone');
  if (!choice.enough) throw new RewardRefused('reward_balance');
  const [kind, item, section, value] = givesColumns(choice.gives);
  await mutate(
    tx,
    `update orders set reward_card_id = ?, reward_title = ?, reward_kind = ?, reward_item_id = ?, reward_section_id = ?, reward_value = ?,
                       reward_points = ?, reward_stamps = ?, reward_status = 'held'
      where id = ? and merchant_id = ? and reward_status is null`,
    [card.id, choice.title, kind, item, section, value, choice.unit === 'points' ? choice.cost : 0, choice.unit === 'stamps' ? choice.cost : 0, orderId, merchantId]
  );
}

/** The order was served: its held reward comes off the card, as a redeem in the card's history. */
export async function spendOrderReward(merchantId: string, orderId: string, staffId: string | null): Promise<string | null> {
  return withTransaction(async (db) => {
    const order = await selectOne<{ id: string; order_number: number; branch_id: string; reward_card_id: string; reward_title: string; reward_points: number; reward_stamps: number }>(
      db,
      `select id, order_number, branch_id, reward_card_id, reward_title, reward_points, reward_stamps from orders
        where id = ? and merchant_id = ? and reward_status = 'held' for update`,
      [orderId, merchantId]
    );
    if (!order) return null;
    const card = await selectOne<{ id: string; points: number; stamps: number }>(
      db,
      'select id, points, stamps from cards where id = ? and merchant_id = ? for update',
      [order.reward_card_id, merchantId]
    );
    const time = nowIso();
    if (card) {
      // the hold kept these, so they are there; never below zero all the same
      const points = Math.min(Number(order.reward_points), Math.max(0, Number(card.points)));
      const stamps = Math.min(Number(order.reward_stamps), Math.max(0, Number(card.stamps)));
      const newPoints = Number(card.points) - points;
      const newStamps = Number(card.stamps) - stamps;
      await mutate(
        db,
        `insert into transactions (id, merchant_id, card_id, branch_id, staff_id, type, amount, points, stamps, note, order_id, created_at, points_after, stamps_after)
         values (?, ?, ?, ?, ?, 'redeem', 0, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), merchantId, card.id, order.branch_id, staffId, -points, -stamps, `${order.reward_title} · طلب #${order.order_number}`, order.id, time, newPoints, newStamps]
      );
      await mutate(db, 'update cards set points = ?, stamps = ?, updated_at = ? where id = ? and merchant_id = ?', [newPoints, newStamps, time, card.id, merchantId]);
      await mutate(
        db,
        `insert into wallet_sync_queue (id, merchant_id, card_id, platform, reason, status, created_at) values (?, ?, ?, 'google', 'redeem', 'queued', ?)`,
        [newId(), merchantId, card.id, time]
      );
    }
    await mutate(db, `update orders set reward_status = 'used' where id = ? and merchant_id = ?`, [orderId, merchantId]);
    return card?.id ?? null;
  });
}

/**
 * The order was cancelled: a held reward is let go; one already used goes back onto the card.
 */
export async function releaseOrderReward(merchantId: string, orderId: string, staffId: string | null): Promise<void> {
  await withTransaction(async (db) => {
    const order = await selectOne<{ reward_status: string | null; reward_card_id: string | null; reward_title: string; reward_points: number; reward_stamps: number; order_number: number; branch_id: string }>(
      db,
      'select reward_status, reward_card_id, reward_title, reward_points, reward_stamps, order_number, branch_id from orders where id = ? and merchant_id = ? for update',
      [orderId, merchantId]
    );
    if (!order?.reward_status || order.reward_status === 'released') return;
    if (order.reward_status === 'used' && order.reward_card_id) {
      const card = await selectOne<{ id: string; points: number; stamps: number }>(db, 'select id, points, stamps from cards where id = ? and merchant_id = ? for update', [
        order.reward_card_id,
        merchantId,
      ]);
      if (card) {
        const time = nowIso();
        const newPoints = Number(card.points) + Number(order.reward_points);
        const newStamps = Number(card.stamps) + Number(order.reward_stamps);
        await mutate(
          db,
          `insert into transactions (id, merchant_id, card_id, branch_id, staff_id, type, amount, points, stamps, note, created_at, points_after, stamps_after)
           values (?, ?, ?, ?, ?, 'adjust', 0, ?, ?, ?, ?, ?, ?)`,
          [newId(), merchantId, card.id, order.branch_id, staffId, Number(order.reward_points), Number(order.reward_stamps), `رجوع ${order.reward_title}: الطلب #${order.order_number} اتلغى`, time, newPoints, newStamps]
        );
        await mutate(db, 'update cards set points = ?, stamps = ?, updated_at = ? where id = ? and merchant_id = ?', [newPoints, newStamps, time, card.id, merchantId]);
      }
    }
    await mutate(db, `update orders set reward_status = 'released' where id = ? and merchant_id = ?`, [orderId, merchantId]);
  });
}

/** For the cashier: this card's orders with a reward in the last day, held or used. */
export async function recentRewardOrders(merchantId: string, cardId: string) {
  return all<{ id: string; order_number: number; reward_title: string; reward_points: number; reward_stamps: number; reward_status: string; created_at: string }>(
    `select id, order_number, reward_title, reward_points, reward_stamps, reward_status, created_at from orders
      where merchant_id = ? and reward_card_id = ? and reward_status in ('held', 'used') and created_at >= ?
      order by created_at desc limit 5`,
    [merchantId, cardId, new Date(Date.now() - 86_400_000).toISOString()]
  );
}
