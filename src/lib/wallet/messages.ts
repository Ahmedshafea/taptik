import { all, newId, nowIso, one, run, write, type SqlValue } from '../db';
import { featureBlockReason } from '../billing/entitlements';
import { getWalletState } from './config';
import { addMessage, patchObject, WalletApiError } from './google';
import { parseSettings, type WinbackSettings } from '../app-settings';
import { hourInZone } from '../hours';
import { pushConfigured, pushToCard } from '../push';

/**
 * Offers sent to every Google Wallet card with the addMessage API.
 *
 * Limits, read from Google's current documentation and enforced here in code:
 *  - NOTIFY_MAX_PER_24H = 3: "a maximum of 3 messages that trigger a push notification in a 24 hour
 *    period" per pass (a 4th gets QuotaExceededException).
 *    https://developers.google.com/wallet/retail/loyalty-cards/use-cases/trigger-push-notifications
 *  - OBJECT_MESSAGES_MAX = 10: LoyaltyObject.messages[] "maximum number of these fields is 10".
 *    https://developers.google.com/wallet/reference/rest/v1/loyaltyobject
 *  - Google documents NO separate per-issuer message count. The 24 hour limit is per pass, so the
 *    owner-facing counter is the busiest card's count: every offer reaches every card.
 * HEADER_MAX / BODY_MAX are this app's own caps (Google gives no numbers), kept short on purpose.
 */
export const NOTIFY_MAX_PER_24H = 3;
export const OBJECT_MESSAGES_MAX = 10;
export const HEADER_MAX = 60;
export const BODY_MAX = 300;
const DAY_MS = 24 * 3600 * 1000;
const MAX_ATTEMPTS = 5;

export type MessageErrorCode = 'not_configured' | 'invalid' | 'limit_reached' | 'no_recipients' | 'plan_feature' | 'subscription_blocked';

export class MessageError extends Error {
  code: MessageErrorCode;
  resetsAt: string | null;
  constructor(code: MessageErrorCode, resetsAt: string | null = null) {
    super(code);
    this.code = code;
    this.resetsAt = resetsAt;
  }
}

export interface Quota {
  max: number;
  used: number; // the busiest card's notifying messages in the last 24 hours
  remaining: number;
  /** when one more slot frees up on the busiest card; null when nothing is used */
  resetsAt: string | null;
}

export async function messageQuota(merchantId: string, now = new Date()): Promise<Quota> {
  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const rows = await all<{ card_id: string; sent_at: string }>(
    `select card_id, sent_at from wallet_message_deliveries
     where merchant_id = ? and status = 'sent' and message_type = 'TEXT_AND_NOTIFY' and sent_at >= ?
     order by sent_at asc`,
    [merchantId, since]
  );
  const byCard = new Map<string, string[]>();
  for (const r of rows) {
    if (!byCard.has(r.card_id)) byCard.set(r.card_id, []);
    byCard.get(r.card_id)!.push(r.sent_at);
  }
  let used = 0;
  let resetsAt: string | null = null;
  for (const times of byCard.values()) {
    if (times.length > used || (times.length === used && resetsAt && times[0] < resetsAt)) {
      used = times.length;
      resetsAt = new Date(new Date(times[0]).getTime() + DAY_MS).toISOString();
    }
  }
  return { max: NOTIFY_MAX_PER_24H, used, remaining: Math.max(0, NOTIFY_MAX_PER_24H - used), resetsAt };
}

/** Days a card may go without a visit before it counts as away: 7 to 365. */
export const AWAY_MIN_DAYS = 7;
export const AWAY_MAX_DAYS = 365;
export const clampAwayDays = (value: number) => Math.min(AWAY_MAX_DAYS, Math.max(AWAY_MIN_DAYS, Math.round(Number.isFinite(value) ? value : 30)));
/** a customer gets the automatic message at most once in this many days, however long they stay away */
export const WINBACK_GAP_DAYS = 30;

/** the moment before which the last visit (or the card's start, if never visited) makes a card "away" */
const awaySince = (days: number, now: Date) => new Date(now.getTime() - days * DAY_MS).toISOString();
const AWAY_SQL = `coalesce(last_visit_at, issued_at, created_at) < ?`;

/**
 * A card the shop can message: on Google Wallet (when Wallet is set up) or with a phone
 * that turned on the card's notifications (when push is set up). `c` is the cards alias.
 */
async function reachSql(countAnyway = false): Promise<string | null> {
  let wallet = (await getWalletState()).configured;
  let push = pushConfigured();
  if (!wallet && !push) {
    if (!countAnyway) return null;
    // only counting (nothing set up to send yet): every card that could be reached
    wallet = true;
    push = true;
  }
  const parts = [
    wallet ? 'c.wallet_object_id is not null' : null,
    push ? 'exists (select 1 from push_subscriptions s where s.card_id = c.id)' : null,
  ].filter(Boolean);
  return `(${parts.join(' or ')})`;
}

/** The cards a message goes to, each with how: by push when the phone allows it, else the Wallet pass. */
async function reachableCards(merchantId: string, extraSql: string, params: SqlValue[], countAnyway = false) {
  const reach = await reachSql(countAnyway);
  if (!reach) return [];
  return all<{ id: string; wallet_object_id: string | null; push: number }>(
    `select c.id, c.wallet_object_id, ${pushConfigured() ? 'exists (select 1 from push_subscriptions s where s.card_id = c.id)' : 'false'} as push
       from cards c where c.merchant_id = ? and c.status = 'active' and ${reach} ${extraSql}`,
    [merchantId, ...params]
  );
}

/** Cards the shop can message (Wallet or push); with `awayDays`, only those with no visit for that many days. */
export async function recipientCount(merchantId: string, awayDays: number | null = null, now = new Date()): Promise<number> {
  const reach = await reachSql(true);
  if (!reach) return 0;
  const away = AWAY_SQL.replace(/last_visit_at|issued_at|created_at/g, (col) => `c.${col}`);
  const row = await one<{ total: number }>(
    `select count(*) as total from cards c where c.merchant_id = ? and c.status = 'active' and ${reach}
     ${awayDays ? `and ${away}` : ''}`,
    awayDays ? [merchantId, awaySince(awayDays, now)] : [merchantId]
  );
  return Number(row?.total ?? 0);
}

export async function createCampaign(input: {
  merchantId: string;
  staffId: string;
  header: string;
  body: string;
  notify: boolean;
  /** only cards with no visit for this many days (null: every card) */
  awayDays?: number | null;
  now?: Date;
}): Promise<{ id: string; recipients: number }> {
  const planBlock = await featureBlockReason(input.merchantId, 'wallet_messages');
  if (planBlock) throw new MessageError(planBlock as never);
  const header = input.header.trim();
  const body = input.body.trim();
  if (!header || !body || header.length > HEADER_MAX || body.length > BODY_MAX) throw new MessageError('invalid');

  if (!(await reachSql())) throw new MessageError('not_configured');

  if (input.notify) {
    const quota = await messageQuota(input.merchantId, input.now);
    if (quota.remaining < 1) throw new MessageError('limit_reached', quota.resetsAt);
  }

  const awayDays = input.awayDays ? clampAwayDays(input.awayDays) : null;
  const cards = await reachableCards(
    input.merchantId,
    awayDays ? `and ${AWAY_SQL.replace(/last_visit_at|issued_at|created_at/g, (col) => `c.${col}`)}` : '',
    awayDays ? [awaySince(awayDays, input.now ?? new Date())] : []
  );
  if (cards.length === 0) throw new MessageError('no_recipients');

  const id = await queueMessage(input.merchantId, { header, body, notify: input.notify, staffId: input.staffId, kind: 'manual', awayDays }, cards);
  return { id, recipients: cards.length };
}

/** Records one message and a queued delivery per card; the deliveries go out with drainMessageDeliveries. */
async function queueMessage(
  merchantId: string,
  input: { header: string; body: string; notify: boolean; staffId: string | null; kind: 'manual' | 'winback'; awayDays: number | null },
  cards: { id: string; wallet_object_id: string | null; push: number | boolean }[]
): Promise<string> {
  const id = newId();
  const time = nowIso();
  // one delivery row per card, written in batches inside one transaction: a message to
  // thousands of cards is a few statements, and a failure leaves no half-queued campaign
  const rows = cards.map((card) =>
    // a phone with the card's notifications on gets a push; otherwise the Wallet pass
    card.push || !card.wallet_object_id
      ? { id: newId(), card_id: card.id, object_id: 'push', message_type: 'PUSH' }
      : { id: newId(), card_id: card.id, object_id: card.wallet_object_id, message_type: input.notify ? 'TEXT_AND_NOTIFY' : 'TEXT' }
  );
  const BATCH = 1000;
  const batches: { sql: string; params: SqlValue[] }[] = [];
  for (let start = 0; start < rows.length; start += BATCH) {
    batches.push({
      sql: `insert into wallet_message_deliveries (id, merchant_id, message_id, card_id, object_id, message_type, status, created_at, updated_at)
            select x.id, ?, ?, x.card_id, x.object_id, x.message_type, 'queued', ?, ?
              from json_to_recordset(?::json) as x(id text, card_id text, object_id text, message_type text)`,
      params: [merchantId, id, time, time, JSON.stringify(rows.slice(start, start + BATCH))],
    });
  }
  await write([
    {
      sql: `insert into wallet_messages (id, merchant_id, header, body, notify, created_by, created_at, kind, audience_days) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, merchantId, input.header, input.body, input.notify ? 1 : 0, input.staffId, time, input.kind, input.awayDays],
    },
    ...batches,
  ]);
  return id;
}

/**
 * The cards due the automatic «we miss you» message: on Google Wallet, no visit for `days`,
 * no such message in the last WINBACK_GAP_DAYS, and not already at Google's 3 notifications
 * today (those wait for a later day).
 */
async function winbackCards(merchantId: string, days: number, now: Date) {
  return reachableCards(
    merchantId,
    `and ${AWAY_SQL.replace(/last_visit_at|issued_at|created_at/g, (col) => `c.${col}`)}
       and not exists (select 1 from wallet_message_deliveries d join wallet_messages m on m.id = d.message_id
                       where d.card_id = c.id and m.kind = 'winback' and d.created_at >= ?)
       and (select count(*) from wallet_message_deliveries d
            where d.card_id = c.id and d.status = 'sent' and d.message_type = 'TEXT_AND_NOTIFY' and d.sent_at >= ?) < ?`,
    [awaySince(days, now), awaySince(WINBACK_GAP_DAYS, now), new Date(now.getTime() - DAY_MS).toISOString(), NOTIFY_MAX_PER_24H],
    true
  );
}

export type WinbackResult = { merchantId: string; status: 'queued' | 'none_due' | 'already_today' | 'not_configured' | 'plan'; cards: number };

/** The «we miss you» message for one shop, at most once a day. */
export async function runWinback(merchantId: string, settings: WinbackSettings, now = new Date()): Promise<WinbackResult> {
  const days = clampAwayDays(settings.days);
  const header = settings.header.trim().slice(0, HEADER_MAX);
  const body = settings.body.trim().slice(0, BODY_MAX);
  if (await featureBlockReason(merchantId, 'wallet_messages')) return { merchantId, status: 'plan', cards: 0 };
  const today = await one<{ id: string }>(`select id from wallet_messages where merchant_id = ? and kind = 'winback' and created_at >= ?`, [
    merchantId,
    new Date(now.getTime() - 20 * 3600 * 1000).toISOString(),
  ]);
  if (today) return { merchantId, status: 'already_today', cards: 0 };
  const cards = header && body ? await winbackCards(merchantId, days, now) : [];
  // without Google Wallet set up nothing is queued, so no old message piles up for later
  // nothing set up to deliver: nothing is queued, so no old message piles up for later
  if (!(await reachSql())) return { merchantId, status: 'not_configured', cards: cards.length };
  if (cards.length === 0) return { merchantId, status: 'none_due', cards: 0 };
  await queueMessage(merchantId, { header, body, notify: true, staffId: null, kind: 'winback', awayDays: days }, cards);
  return { merchantId, status: 'queued', cards: cards.length };
}

/** The hour, in each shop's own time, from which the automatic message goes out. */
export const WINBACK_HOUR = 11;

/** Every shop that switched it on and whose 11 o'clock has come; then the deliveries go out. */
export async function runWinbackForAll(now = new Date()): Promise<WinbackResult[]> {
  const shops = await all<{ id: string; timezone: string | null; app_settings: string | null }>(
    `select id, timezone, app_settings from merchants where app_settings like '%"winback"%'`
  );
  const out: WinbackResult[] = [];
  for (const shop of shops) {
    const { winback } = parseSettings(shop.app_settings);
    if (!winback.enabled) continue;
    if (hourInZone(shop.timezone || 'Africa/Cairo', now) < WINBACK_HOUR) continue;
    out.push(await runWinback(shop.id, winback, now));
  }
  if (out.some((result) => result.status === 'queued')) {
    await drainMessageDeliveries(500);
    await drainPushDeliveries(500);
  }
  return out;
}

export function buildMessageBody(input: { id: string; header: string; body: string; type: 'TEXT' | 'TEXT_AND_NOTIFY' }) {
  return { id: input.id, header: input.header, body: input.body, messageType: input.type };
}

const messageIdFor = (messageId: string) => `offer_${messageId.replace(/[^A-Za-z0-9]/g, '').slice(0, 24)}`;

/** Deliver due rows. Never throws: every failure is recorded on the row. */
export async function drainMessageDeliveries(limit = 25): Promise<{ sent: number; failed: number; retry: number }> {
  const out = { sent: 0, failed: 0, retry: 0 };
  const state = await getWalletState();
  if (!state.configured) return out;

  const due = await all<{
    id: string;
    merchant_id: string;
    message_id: string;
    card_id: string;
    object_id: string;
    message_type: string;
    attempts: number;
    header: string;
    body: string;
  }>(
    `select d.id, d.merchant_id, d.message_id, d.card_id, d.object_id, d.message_type, d.attempts, m.header, m.body
     from wallet_message_deliveries d join wallet_messages m on m.id = d.message_id
     where d.status = 'queued' and d.message_type <> 'PUSH' and (d.next_attempt_at is null or d.next_attempt_at <= ?)
     order by d.created_at asc limit ?`,
    [nowIso(), limit]
  );

  for (const d of due) {
    try {
      // per-card guards, in code: the 24 hour notify limit and the 10 message cap
      let type = d.message_type as 'TEXT' | 'TEXT_AND_NOTIFY';
      if (type === 'TEXT_AND_NOTIFY') {
        const since = new Date(Date.now() - DAY_MS).toISOString();
        const recent = await one<{ total: number }>(
          `select count(*) as total from wallet_message_deliveries
           where card_id = ? and status = 'sent' and message_type = 'TEXT_AND_NOTIFY' and sent_at >= ?`,
          [d.card_id, since]
        );
        if (Number(recent?.total ?? 0) >= NOTIFY_MAX_PER_24H) type = 'TEXT'; // Google's documented remedy
      }

      const live = await all<{ id: string; message_id: string; header: string; body: string }>(
        `select d2.id, d2.message_id, m.header, m.body
         from wallet_message_deliveries d2 join wallet_messages m on m.id = d2.message_id
         where d2.card_id = ? and d2.status = 'sent' and d2.pruned = 0 order by d2.sent_at asc`,
        [d.card_id]
      );
      if (live.length >= OBJECT_MESSAGES_MAX) {
        const keep = live.slice(live.length - (OBJECT_MESSAGES_MAX - 1));
        await patchObject(state.config, d.object_id, {
          messages: keep.map((k) => buildMessageBody({ id: messageIdFor(k.message_id), header: k.header, body: k.body, type: 'TEXT' })),
        });
        for (const gone of live.slice(0, live.length - keep.length)) {
          await run('update wallet_message_deliveries set pruned = 1 where id = ?', [gone.id]);
        }
      }

      await addMessage(
        state.config,
        d.object_id,
        buildMessageBody({ id: messageIdFor(d.message_id), header: d.header, body: d.body, type })
      );
      const time = nowIso();
      await run(
        `update wallet_message_deliveries set status = 'sent', message_type = ?, sent_at = ?, last_error = null, updated_at = ? where id = ?`,
        [type, time, time, d.id]
      );
      out.sent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attempts = Number(d.attempts ?? 0) + 1;
      const permanent = error instanceof WalletApiError && error.status >= 400 && error.status < 500 && error.status !== 429;
      const final = permanent || attempts >= MAX_ATTEMPTS;
      await run(
        `update wallet_message_deliveries set attempts = ?, last_error = ?, status = ?, next_attempt_at = ?, updated_at = ? where id = ?`,
        [
          attempts,
          message.slice(0, 400),
          final ? 'failed' : 'queued',
          new Date(Date.now() + Math.min(60, 2 ** attempts) * 60_000).toISOString(),
          nowIso(),
          d.id,
        ]
      );
      if (final) out.failed += 1;
      else out.retry += 1;
    }
  }
  return out;
}

export async function listCampaigns(merchantId: string, limit = 10) {
  return all<{
    id: string;
    header: string;
    body: string;
    notify: number;
    created_at: string;
    kind: string;
    audience_days: number | null;
    total: number;
    sent: number;
    failed: number;
    queued: number;
    /** why the last card that failed did: Google's own words, so the shop sees the reason, not a count */
    last_error: string | null;
  }>(
    `select m.id, m.header, m.body, m.notify, m.created_at, m.kind, m.audience_days,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id) as total,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id and d.status = 'sent') as sent,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id and d.status = 'failed') as failed,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id and d.status = 'queued') as queued,
            (select d.last_error from wallet_message_deliveries d
              where d.message_id = m.id and d.status = 'failed' and d.last_error is not null
              order by d.updated_at desc limit 1) as last_error
     from wallet_messages m where m.merchant_id = ? order by m.created_at desc limit ?`,
    [merchantId, limit]
  );
}

/** Sends queued push deliveries (cards whose phone turned notifications on). Never throws. */
export async function drainPushDeliveries(limit = 200): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  if (!pushConfigured()) return out;
  const due = await all<{ id: string; card_id: string; message_id: string; header: string; body: string; card_code: string | null }>(
    `select d.id, d.card_id, d.message_id, m.header, m.body, c.card_code
       from wallet_message_deliveries d
       join wallet_messages m on m.id = d.message_id
       join cards c on c.id = d.card_id
      where d.status = 'queued' and d.message_type = 'PUSH'
      order by d.created_at asc limit ?`,
    [limit]
  );
  for (const d of due) {
    const result = await pushToCard(d.card_id, {
      title: d.header,
      body: d.body,
      url: d.card_code ? `/card/${d.card_code}` : '/',
      tag: `message-${d.message_id}`,
      icon: d.card_code ? `/card/${d.card_code}/icon?size=192` : undefined,
    }).catch(() => ({ sent: 0, failed: 1 }));
    const time = nowIso();
    if (result.sent > 0) {
      out.sent += 1;
      await run(`update wallet_message_deliveries set status = 'sent', sent_at = ?, last_error = null, updated_at = ? where id = ?`, [time, time, d.id]);
    } else {
      out.failed += 1;
      await run(`update wallet_message_deliveries set status = 'failed', last_error = ?, updated_at = ? where id = ?`, ['no phone reached', time, d.id]);
    }
  }
  return out;
}
