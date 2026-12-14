import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { all, newId, nowIso, one, run } from './db';
import { featureBlockReason, getEntitlement } from './billing/entitlements';
import { addDays, dayStartIso, todayKey } from './insights';
import { deliverMail, mailProvider } from './email';
import { getAppSettings } from './repo/alerts';
import { parseSettings } from './app-settings';
import { hourInZone } from './hours';

/**
 * The daily summary for the merchant owner.
 *
 * It is ALWAYS produced and written to data/outbox/ (and kept in the digests
 * table, readable on the /digest screen). It is only emailed when the platform
 * mail account (Gmail SMTP) is set up.
 */

export interface DigestData {
  merchantName: string;
  currency: string;
  dayKey: string;
  operations: number;
  earns: number;
  redeems: number;
  amount: number;
  stamps: number;
  points: number;
  rejected: number;
  perCashier: {
    name: string;
    branch: string;
    operations: number;
    earns: number;
    redeems: number;
    amount: number;
    rejected: number;
  }[];
  alerts: { title: string; severity: string; created_at: string }[];
  /** null when the plan has no ordering */
  orders: {
    count: number;
    sales: number;
    cancelled: number;
    dineIn: number;
    pickup: number;
    delivery: number;
    topItems: { name: string; qty: number }[];
  } | null;
  /** false when the plan has no loyalty: the loyalty part is left out */
  loyalty: boolean;
}

export interface BuiltDigest {
  subject: string;
  text: string;
  html: string;
  data: DigestData;
  recipient: string | null;
}

const num = (n: number) => new Intl.NumberFormat('en-US').format(n);

export function yesterdayKey(timeZone: string, now = new Date()): string {
  return addDays(todayKey(timeZone, now), -1);
}

export async function buildDigest(merchantId: string, dayKey?: string, now = new Date()): Promise<BuiltDigest | null> {
  const merchant = await one<{ id: string; name: string; currency: string; timezone: string }>(
    'select id, name, currency, timezone from merchants where id = ?',
    [merchantId]
  );
  if (!merchant) return null;

  const day = dayKey ?? yesterdayKey(merchant.timezone, now);
  const startIso = dayStartIso(day, merchant.timezone);
  const endIso = dayStartIso(addDays(day, 1), merchant.timezone);

  const tx = await all<{ staff_id: string | null; branch: string | null; staff: string | null; type: string; amount: number; stamps: number; points: number }>(
    `select t.staff_id, coalesce(s.full_name, s.email) as staff, b.name as branch, t.type, t.amount, t.stamps, t.points
     from transactions t
     left join staff s on s.id = t.staff_id and s.merchant_id = t.merchant_id
     left join branches b on b.id = t.branch_id and b.merchant_id = t.merchant_id
     where t.merchant_id = ? and t.created_at >= ? and t.created_at < ?`,
    [merchantId, startIso, endIso]
  );
  const attempts = await all<{ staff_id: string | null; staff: string | null; branch: string | null }>(
    `select a.staff_id, coalesce(s.full_name, s.email) as staff, b.name as branch
     from cashier_attempts a
     left join staff s on s.id = a.staff_id and s.merchant_id = a.merchant_id
     left join branches b on b.id = a.branch_id and b.merchant_id = a.merchant_id
     where a.merchant_id = ? and a.created_at >= ? and a.created_at < ?`,
    [merchantId, startIso, endIso]
  );

  const cashiers = new Map<string, DigestData['perCashier'][number]>();
  const slot = (id: string | null, name: string | null, branch: string | null) => {
    const key = id ?? 'none';
    if (!cashiers.has(key)) {
      cashiers.set(key, { name: name ?? '—', branch: branch ?? '—', operations: 0, earns: 0, redeems: 0, amount: 0, rejected: 0 });
    }
    return cashiers.get(key)!;
  };

  let amount = 0;
  let stamps = 0;
  let points = 0;
  let earns = 0;
  let redeems = 0;
  for (const row of tx) {
    const c = slot(row.staff_id, row.staff, row.branch);
    c.operations += 1;
    if (row.type === 'earn') {
      earns += 1;
      c.earns += 1;
      c.amount += Number(row.amount ?? 0);
      amount += Number(row.amount ?? 0);
      stamps += Number(row.stamps ?? 0);
      points += Number(row.points ?? 0);
    }
    if (row.type === 'redeem') {
      redeems += 1;
      c.redeems += 1;
    }
  }
  for (const row of attempts) slot(row.staff_id, row.staff, row.branch).rejected += 1;

  const alerts = await all<{ title: string; severity: string; created_at: string }>(
    `select title, severity, created_at from alerts where merchant_id = ? and is_read = 0 order by created_at desc limit 20`,
    [merchantId]
  );

  const plan = await getEntitlement(merchantId, now);
  let orders: DigestData['orders'] = null;
  if (plan.features.includes('orders')) {
    const rows = await all<{ mode: string; status: string; total: number }>(
      `select mode, status, total from orders where merchant_id = ? and created_at >= ? and created_at < ?`,
      [merchantId, startIso, endIso]
    );
    const kept = rows.filter((row) => row.status !== 'cancelled');
    const top = await all<{ name: string; qty: number }>(
      `select i.name_ar as name, sum(i.qty) as qty
         from order_items i join orders o on o.id = i.order_id
        where o.merchant_id = ? and o.created_at >= ? and o.created_at < ? and o.status != 'cancelled'
        group by i.name_ar order by sum(i.qty) desc limit 3`,
      [merchantId, startIso, endIso]
    );
    orders = {
      count: kept.length,
      sales: Math.round(kept.reduce((sum, row) => sum + Number(row.total ?? 0), 0) * 100) / 100,
      cancelled: rows.length - kept.length,
      dineIn: kept.filter((row) => row.mode === 'dine_in').length,
      pickup: kept.filter((row) => row.mode === 'pickup').length,
      delivery: kept.filter((row) => row.mode === 'delivery').length,
      topItems: top.map((row) => ({ name: row.name, qty: Number(row.qty) })),
    };
  }
  const loyalty = plan.features.includes('loyalty');

  const owner = await one<{ email: string }>(
    `select email from staff where merchant_id = ? and role = 'owner' and status = 'active' order by created_at asc limit 1`,
    [merchantId]
  );

  const data: DigestData = {
    merchantName: merchant.name,
    currency: merchant.currency,
    dayKey: day,
    operations: tx.length,
    earns,
    redeems,
    amount: Math.round(amount * 100) / 100,
    stamps,
    points,
    rejected: attempts.length,
    perCashier: [...cashiers.values()]
      .map((c) => ({ ...c, amount: Math.round(c.amount * 100) / 100 }))
      .sort((a, b) => b.operations - a.operations),
    alerts,
    orders,
    loyalty,
  };

  const lines: string[] = [];
  lines.push(`ملخص يوم ${day} - ${merchant.name}`);
  lines.push('');
  if (orders) {
    lines.push('الطلبات:');
    lines.push(`عدد الطلبات: ${num(orders.count)} (ترابيزة ${num(orders.dineIn)}، تيك أواي ${num(orders.pickup)}، دليفري ${num(orders.delivery)})`);
    lines.push(`إجمالي الطلبات: ${num(orders.sales)} ${merchant.currency}`);
    if (orders.cancelled > 0) lines.push(`طلبات اتلغت: ${num(orders.cancelled)}`);
    if (orders.topItems.length > 0) lines.push(`الأكثر طلباً: ${orders.topItems.map((item) => `${item.name} (${num(item.qty)})`).join('، ')}`);
    lines.push('');
  }
  if (loyalty) {
  lines.push('الولاء:');
  lines.push(`عدد العمليات: ${num(data.operations)} (زيارات: ${num(earns)}، مكافآت اتصرفت: ${num(redeems)})`);
  lines.push(`إجمالي المبالغ المسجلة: ${num(data.amount)} ${merchant.currency}`);
  lines.push(`أختام اتضافت: ${num(stamps)} | نقاط اتضافت: ${num(points)}`);
  lines.push(`محاولات اترفضت: ${num(data.rejected)}`);
  lines.push('');
  lines.push('لكل موظف:');
  if (data.perCashier.length === 0) lines.push('- مفيش عمليات في اليوم ده');
  for (const c of data.perCashier) {
    lines.push(
      `- ${c.name} (${c.branch}): ${num(c.operations)} عملية، ${num(c.amount)} ${merchant.currency}، مكافآت ${num(c.redeems)}، مرفوض ${num(c.rejected)}`
    );
  }
  lines.push('');
  lines.push(`تنبيهات مفتوحة: ${num(alerts.length)}`);
  for (const a of alerts) lines.push(`- [${a.severity}] ${a.title}`);
  if (alerts.length === 0) lines.push('- مفيش تنبيهات مفتوحة');
  }
  const text = lines.join('\n');

  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!doctype html><html dir="rtl" lang="ar"><body style="font-family:Tahoma,Arial,sans-serif;line-height:1.7"><pre style="font-family:inherit;white-space:pre-wrap">${esc(text)}</pre></body></html>`;

  return {
    subject: `ملخص ${day} - ${merchant.name}`,
    text,
    html,
    data,
    recipient: owner?.email ?? null,
  };
}

function onWorkers(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

export function outboxDir(): string {
  // Serverless hosts only allow writing to the temp folder; the database row is the real record there.
  if (process.env.VERCEL === '1' || onWorkers()) return path.join(os.tmpdir(), 'outbox');
  return path.join(process.cwd(), 'data', 'outbox');
}

export interface DigestRun {
  merchantId: string;
  dayKey: string;
  outboxPath: string;
  status: 'written' | 'sent' | 'failed' | 'skipped';
  recipient: string | null;
  error?: string;
}

export async function runDigest(merchantId: string, opts: { dayKey?: string; force?: boolean; scheduled?: boolean } = {}): Promise<DigestRun | null> {
  // the daily digest is a plan feature, checked here on the server
  if (await featureBlockReason(merchantId, 'daily_digest')) return null;
  // the owner may turn the email off: the digest is still kept for the dashboard
  const emailOn = (await getAppSettings(merchantId)).email.digestEnabled;
  const built = await buildDigest(merchantId, opts.dayKey);
  if (!built) return null;
  const day = built.data.dayKey;

  const existing = await one<{ id: string; status: string; outbox_path: string | null }>(
    'select id, status, outbox_path from digests where merchant_id = ? and day_key = ?',
    [merchantId, day]
  );
  // sent already; or, in the hourly runs, made already (a failed send is tried again next hour)
  if (existing && !opts.force && (existing.status === 'sent' || (opts.scheduled && existing.status !== 'failed'))) {
    return { merchantId, dayKey: day, outboxPath: existing.outbox_path ?? '', status: 'skipped', recipient: built.recipient };
  }

  // 1. a local copy where the host has a disk (best effort: Workers may have none)
  const dir = outboxDir();
  const slug = built.data.merchantName.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || merchantId.slice(0, 8);
  const file = path.join(dir, `${day}-${slug}.txt`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      file,
      `To: ${built.recipient ?? '(owner email missing)'}\nSubject: ${built.subject}\n\n${built.text}\n`,
      'utf8'
    );
    fs.writeFileSync(path.join(dir, `${day}-${slug}.html`), built.html, 'utf8');
  } catch (writeError) {
    console.warn('[digest] could not write the local copy', writeError);
  }

  // 2. Email, only when the mail account is set up
  let status: DigestRun['status'] = 'written';
  let error: string | undefined;
  if (emailOn && (await mailProvider()) && built.recipient) {
    const result = await deliverMail({
      to: built.recipient,
      senderName: built.data.merchantName,
      subject: built.subject,
      text: built.text,
      html: built.html,
    });
    if (result.sent) status = 'sent';
    else {
      status = 'failed';
      error = `${result.reason}${result.detail ? `: ${result.detail}` : ''}`;
    }
  }

  const time = nowIso();
  if (existing) {
    await run(
      `update digests set recipient = ?, subject = ?, body_text = ?, outbox_path = ?, status = ?, error = ?, updated_at = ? where id = ?`,
      [built.recipient, built.subject, built.text, file, status, error ?? null, time, existing.id]
    );
  } else {
    await run(
      `insert into digests (id, merchant_id, day_key, recipient, subject, body_text, outbox_path, status, error, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [newId(), merchantId, day, built.recipient, built.subject, built.text, file, status, error ?? null, time, time]
    );
  }
  return { merchantId, dayKey: day, outboxPath: file, status, recipient: built.recipient, error };
}

export async function runDigestForAll(opts: { dayKey?: string; force?: boolean; scheduled?: boolean } = {}): Promise<DigestRun[]> {
  // the settings come with the shops, so the hourly run is one read, not one per shop
  const merchants = await all<{ id: string; timezone: string | null; app_settings: string | null }>(
    'select id, timezone, app_settings from merchants order by created_at asc'
  );
  const out: DigestRun[] = [];
  for (const m of merchants) {
    // The hourly runs: a shop gets its digest once its chosen hour has come in its
    // own time zone. A digest already sent today is skipped by runDigest itself.
    if (opts.scheduled) {
      const email = parseSettings(m.app_settings).email;
      if (hourInZone(m.timezone || 'Africa/Cairo') < email.digestHour) continue;
    }
    const r = await runDigest(m.id, opts);
    if (r) out.push(r);
  }
  return out;
}
