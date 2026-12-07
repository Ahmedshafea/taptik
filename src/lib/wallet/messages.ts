import { all, newId, nowIso, one, run } from '../db';
import { featureBlockReason } from '../billing/entitlements';
import { getWalletState } from './config';
import { addMessage, patchObject, WalletApiError } from './google';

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

export async function recipientCount(merchantId: string): Promise<number> {
  const row = await one<{ total: number }>(
    `select count(*) as total from cards where merchant_id = ? and status = 'active' and wallet_object_id is not null`,
    [merchantId]
  );
  return Number(row?.total ?? 0);
}

export async function createCampaign(input: {
  merchantId: string;
  staffId: string;
  header: string;
  body: string;
  notify: boolean;
  now?: Date;
}): Promise<{ id: string; recipients: number }> {
  const planBlock = await featureBlockReason(input.merchantId, 'wallet_messages');
  if (planBlock) throw new MessageError(planBlock as never);
  const header = input.header.trim();
  const body = input.body.trim();
  if (!header || !body || header.length > HEADER_MAX || body.length > BODY_MAX) throw new MessageError('invalid');

  const state = await getWalletState();
  if (!state.configured) throw new MessageError('not_configured');

  if (input.notify) {
    const quota = await messageQuota(input.merchantId, input.now);
    if (quota.remaining < 1) throw new MessageError('limit_reached', quota.resetsAt);
  }

  const cards = await all<{ id: string; wallet_object_id: string }>(
    `select id, wallet_object_id from cards where merchant_id = ? and status = 'active' and wallet_object_id is not null`,
    [input.merchantId]
  );
  if (cards.length === 0) throw new MessageError('no_recipients');

  const id = newId();
  const time = nowIso();
  await run(
    `insert into wallet_messages (id, merchant_id, header, body, notify, created_by, created_at) values (?, ?, ?, ?, ?, ?, ?)`,
    [id, input.merchantId, header, body, input.notify ? 1 : 0, input.staffId, time]
  );
  for (const card of cards) {
    await run(
      `insert into wallet_message_deliveries (id, merchant_id, message_id, card_id, object_id, message_type, status,
                                              created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 'queued', ?, ?)`,
      [newId(), input.merchantId, id, card.id, card.wallet_object_id, input.notify ? 'TEXT_AND_NOTIFY' : 'TEXT', time, time]
    );
  }
  return { id, recipients: cards.length };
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
     where d.status = 'queued' and (d.next_attempt_at is null or d.next_attempt_at <= ?)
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
    total: number;
    sent: number;
    failed: number;
    queued: number;
  }>(
    `select m.id, m.header, m.body, m.notify, m.created_at,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id) as total,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id and d.status = 'sent') as sent,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id and d.status = 'failed') as failed,
            (select count(*) from wallet_message_deliveries d where d.message_id = m.id and d.status = 'queued') as queued
     from wallet_messages m where m.merchant_id = ? order by m.created_at desc limit ?`,
    [merchantId, limit]
  );
}
