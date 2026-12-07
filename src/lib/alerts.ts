import { all, newId, nowIso, one, run } from './db';
import { zonedDayStart } from './day';

/**
 * The stored title/body are the Arabic fallback; screens build the text from
 * `params` in the viewer's language (lib/alert-text).
 *
 * Alerts are derived, not hand-written: after every cashier operation the
 * merchant's current day is re-checked and one row per condition per day is
 * inserted. The dedupe key makes the insert idempotent, so calling this after
 * every operation never duplicates a row.
 */

const MIN_REJECTIONS = 5;
const MIN_OPERATIONS = 5;
const OUTLIER_RATIO = 2;

interface AlertInput {
  type: 'card_velocity' | 'cashier_rejections' | 'cashier_outlier';
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
  dedupeKey: string;
  /** Values the display text is built from (lib/alert-text). */
  params: Record<string, string | number>;
  relatedCardId?: string | null;
  relatedCustomerId?: string | null;
}

async function insertAlert(merchantId: string, alert: AlertInput): Promise<void> {
  await run(
    `insert into alerts (id, merchant_id, type, title, body, severity, audience, is_read,
                                   dedupe_key, related_card_id, related_customer_id, created_at, params)
     values (?, ?, ?, ?, ?, ?, 'all', 0, ?, ?, ?, ?, ?)
     on conflict do nothing`,
    [
      newId(),
      merchantId,
      alert.type,
      alert.title,
      alert.body,
      alert.severity,
      alert.dedupeKey,
      alert.relatedCardId ?? null,
      alert.relatedCustomerId ?? null,
      nowIso(),
      JSON.stringify(alert.params),
    ]
  );
}

export async function refreshAlerts(merchantId: string): Promise<void> {
  const merchant = await one<{ timezone: string }>('select timezone from merchants where id = ?', [merchantId]);
  const { startIso, key } = zonedDayStart(merchant?.timezone ?? 'Africa/Cairo');

  // a card collecting more than three stamps in one day
  const busyCards = await all<{ card_id: string; total: number; customer_name: string | null; card_number: string | null }>(
    `select t.card_id, count(*) as total, cu.full_name as customer_name, c.card_number as card_number
     from transactions t
     join cards c on c.id = t.card_id and c.merchant_id = t.merchant_id
     join customers cu on cu.id = c.customer_id and cu.merchant_id = t.merchant_id
     where t.merchant_id = ? and t.type = 'earn' and t.stamps > 0 and t.created_at >= ?
     group by t.card_id, cu.full_name, c.card_number
     having count(*) > 3`,
    [merchantId, startIso]
  );

  for (const row of busyCards) {
    await insertAlert(merchantId, {
      type: 'card_velocity',
      title: `كارت ${row.card_number ?? ''} أخد ${Number(row.total)} أختام النهارده`,
      body: `${row.customer_name ?? ''} · ${Number(row.total)} أختام في يوم واحد`,
      severity: 'warning',
      dedupeKey: `card_velocity:${row.card_id}:${key}`,
      params: { card: row.card_number ?? '', customer: row.customer_name ?? '', n: Number(row.total) },
      relatedCardId: row.card_id,
    });
  }

  // a cashier with many rejected attempts today
  const rejected = await all<{ staff_id: string; total: number; full_name: string | null; email: string }>(
    `select a.staff_id, count(*) as total, s.full_name as full_name, s.email as email
     from cashier_attempts a
     join staff s on s.id = a.staff_id and s.merchant_id = a.merchant_id
     where a.merchant_id = ? and a.created_at >= ? and a.staff_id is not null
     group by a.staff_id, s.full_name, s.email
     having count(*) >= ${MIN_REJECTIONS}`,
    [merchantId, startIso]
  );

  for (const row of rejected) {
    await insertAlert(merchantId, {
      type: 'cashier_rejections',
      title: `${row.full_name ?? row.email}: ${Number(row.total)} محاولات مرفوضة النهارده`,
      body: `الموظف ${row.full_name ?? row.email} عنده ${Number(row.total)} محاولة مرفوضة في يوم واحد`,
      severity: 'warning',
      dedupeKey: `cashier_rejections:${row.staff_id}:${key}`,
      params: { name: row.full_name ?? row.email, n: Number(row.total) },
    });
  }

  // a cashier far above the average of their peers
  const operations = await all<{ staff_id: string; total: number; full_name: string | null; email: string }>(
    `select t.staff_id, count(*) as total, s.full_name as full_name, s.email as email
     from transactions t
     join staff s on s.id = t.staff_id and s.merchant_id = t.merchant_id
     where t.merchant_id = ? and t.created_at >= ? and t.staff_id is not null and t.type = 'earn'
     group by t.staff_id, s.full_name, s.email`,
    [merchantId, startIso]
  );

  if (operations.length > 1) {
    const total = operations.reduce((sum, row) => sum + Number(row.total), 0);
    for (const row of operations) {
      const mine = Number(row.total);
      const peersCount = operations.length - 1;
      if (peersCount === 0) continue;
      const average = (total - mine) / peersCount;
      if (mine < MIN_OPERATIONS || average <= 0) continue;
      if (mine <= average * OUTLIER_RATIO) continue;

      await insertAlert(merchantId, {
        type: 'cashier_outlier',
        title: `${row.full_name ?? row.email} أعلى من متوسط الزملاء`,
        body: `${mine} عملية مقابل متوسط ${Math.round(average * 10) / 10} لزملائه`,
        severity: 'info',
        dedupeKey: `cashier_outlier:${row.staff_id}:${key}`,
        params: { name: row.full_name ?? row.email, mine, avg: Math.round(average * 10) / 10 },
      });
    }
  }
}
