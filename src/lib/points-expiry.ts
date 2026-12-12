import { all, mutate, newId, nowIso, one, selectOne, withTransaction } from './db';

/**
 * Points (or stamps) that expire when a customer stops coming.
 *
 * A program may set points_expire_months. A card's balance expires once that
 * many months pass since its last activity: its last earn or reward, or the day
 * it was made if it has none. Expiring writes an 'expire' row with what was
 * taken off (so the log and the customer's page say why the balance dropped),
 * sets the balance to zero and queues a wallet update. Any new earn or reward
 * starts the clock again. Runs once a day with the daily job.
 */

export const EXPIRY_MONTHS = [3, 6, 12, 24] as const;

function monthsBefore(now: Date, months: number): Date {
  const date = new Date(now);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date;
}

function monthsAfter(from: string, months: number): Date {
  const date = new Date(from);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date;
}

const LAST_ACTIVITY = `coalesce((select max(t.created_at) from transactions t
                                  where t.card_id = c.id and t.merchant_id = c.merchant_id and t.type in ('earn', 'redeem')), c.created_at)`;

/** When this card's balance will expire if nothing happens, or null when its program never expires points. */
export async function cardExpiryDate(merchantId: string, cardId: string): Promise<Date | null> {
  const row = await one<{ months: number | null; last: string | null }>(
    `select p.points_expire_months as months, ${LAST_ACTIVITY} as last
       from cards c join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
      where c.id = ? and c.merchant_id = ?`,
    [cardId, merchantId]
  );
  if (!row || !row.months || !row.last) return null;
  return monthsAfter(String(row.last), Number(row.months));
}

/** Expires every due balance of one shop. Returns how many cards it touched. */
export async function expirePoints(merchantId: string, now = new Date()): Promise<number> {
  const programs = await all<{ id: string; months: number }>(
    'select id, points_expire_months as months from programs where merchant_id = ? and points_expire_months > 0',
    [merchantId]
  );
  let touched = 0;
  for (const program of programs) {
    const cutoff = monthsBefore(now, Number(program.months)).toISOString();
    const due = await all<{ id: string }>(
      `select c.id from cards c
        where c.merchant_id = ? and c.program_id = ? and (c.points > 0 or c.stamps > 0)
          and ${LAST_ACTIVITY} < ?`,
      [merchantId, program.id, cutoff]
    );
    for (const { id } of due) {
      const done = await withTransaction(async (db) => {
        // checked again under the lock: an earn may have just come in
        const card = await selectOne<{ points: number; stamps: number; last: string }>(
          db,
          `select c.points, c.stamps, ${LAST_ACTIVITY} as last from cards c where c.id = ? and c.merchant_id = ? for update`,
          [id, merchantId]
        );
        if (!card || String(card.last) >= cutoff || (Number(card.points) <= 0 && Number(card.stamps) <= 0)) return false;
        const time = nowIso();
        const points = Math.max(0, Number(card.points));
        const stamps = Math.max(0, Number(card.stamps));
        await mutate(
          db,
          `insert into transactions (id, merchant_id, card_id, type, amount, points, stamps, note, created_at, points_after, stamps_after)
           values (?, ?, ?, 'expire', 0, ?, ?, ?, ?, 0, 0)`,
          [newId(), merchantId, id, -points, -stamps, `انتهت بعد ${program.months} شهر من غير زيارة`, time]
        );
        await mutate(db, 'update cards set points = 0, stamps = 0, updated_at = ? where id = ? and merchant_id = ?', [time, id, merchantId]);
        await mutate(
          db,
          `insert into wallet_sync_queue (id, merchant_id, card_id, platform, reason, status, created_at)
           values (?, ?, ?, 'google', 'expire', 'queued', ?)`,
          [newId(), merchantId, id, time]
        );
        return true;
      });
      if (done) touched += 1;
    }
  }
  return touched;
}

/** The daily run over every shop that has an expiring program. */
export async function expirePointsForAll(now = new Date()): Promise<{ merchantId: string; cards: number }[]> {
  const merchants = await all<{ merchant_id: string }>(
    'select distinct merchant_id from programs where points_expire_months > 0'
  );
  const out: { merchantId: string; cards: number }[] = [];
  for (const { merchant_id } of merchants) {
    try {
      out.push({ merchantId: merchant_id, cards: await expirePoints(merchant_id, now) });
    } catch {
      out.push({ merchantId: merchant_id, cards: -1 });
    }
  }
  return out;
}
