import webpush from 'web-push';
import { all, newId, nowIso, one, run } from './db';

/**
 * Web push on the customer's loyalty card: the card page asks the phone for permission
 * (the guest taps a button), the phone's subscription is kept per card, and the shop's
 * card events and messages go out as notifications, with no app and no Google Wallet.
 * Keys: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (and optional VAPID_SUBJECT) in the env.
 */

export function pushPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

export function pushConfigured(): boolean {
  return Boolean(pushPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim());
}

let configured = false;
function setUp(): boolean {
  if (!pushConfigured()) return false;
  if (!configured) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT?.trim() || 'mailto:support@taptikapp.com',
      pushPublicKey()!,
      process.env.VAPID_PRIVATE_KEY!.trim()
    );
    configured = true;
  }
  return true;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Keeps a phone's subscription for a card (the same phone again replaces its row). */
export async function savePushSubscription(merchantId: string, cardId: string, sub: PushSubscriptionInput): Promise<void> {
  await run(
    `insert into push_subscriptions (id, merchant_id, card_id, endpoint, p256dh, auth, failures, created_at)
     values (?, ?, ?, ?, ?, ?, 0, ?)
     on conflict (endpoint) do update set merchant_id = excluded.merchant_id, card_id = excluded.card_id,
       p256dh = excluded.p256dh, auth = excluded.auth, failures = 0, last_error = null`,
    [newId(), merchantId, cardId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, nowIso()]
  );
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await run('delete from push_subscriptions where endpoint = ?', [endpoint]);
}

export interface PushPayload {
  title: string;
  body: string;
  /** opened when the notification is tapped */
  url: string;
  /** a newer notification with the same tag replaces the older one */
  tag?: string;
  icon?: string;
}

/**
 * Sends one notification to every phone that subscribed a card. A subscription the push
 * service says is gone (404/410) is removed; one that keeps failing is dropped after 5 tries.
 */
export async function pushToCard(cardId: string, payload: PushPayload): Promise<{ sent: number; failed: number }> {
  if (!setUp()) return { sent: 0, failed: 0 };
  const subs = await all<{ id: string; endpoint: string; p256dh: string; auth: string; failures: number }>(
    'select id, endpoint, p256dh, auth, failures from push_subscriptions where card_id = ?',
    [cardId]
  );
  let sent = 0;
  let failed = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
        TTL: 24 * 3600,
        urgency: 'normal',
      });
      sent += 1;
      await run('update push_subscriptions set failures = 0, last_error = null, last_sent_at = ? where id = ?', [nowIso(), sub.id]);
    } catch (error) {
      failed += 1;
      const status = (error as { statusCode?: number }).statusCode ?? 0;
      if (status === 404 || status === 410 || sub.failures + 1 >= 5) {
        await run('delete from push_subscriptions where id = ?', [sub.id]);
      } else {
        await run('update push_subscriptions set failures = failures + 1, last_error = ? where id = ?', [
          String((error as Error).message ?? error).slice(0, 300),
          sub.id,
        ]);
      }
    }
  }
  return { sent, failed };
}

/** Whether a card has at least one phone to notify. */
export async function cardHasPush(cardId: string): Promise<boolean> {
  return Boolean(await one('select 1 from push_subscriptions where card_id = ? limit 1', [cardId]));
}

/**
 * After a stamp, points or a reward at the counter (or from an order): tells the guest
 * where the card stands now. One notification per event, replacing the card's last one.
 */
export async function pushCardUpdate(cardId: string, event: 'earn' | 'redeem'): Promise<void> {
  if (!pushConfigured()) return;
  const card = await one<{
    card_code: string | null;
    points: number;
    stamps: number;
    program_type: string;
    stamps_required: number | null;
    reward_title: string | null;
    reward_cost_points: number;
    merchant_name: string;
  }>(
    `select c.card_code, c.points, c.stamps, p.type as program_type, p.stamps_required, p.reward_title, p.reward_cost_points,
            m.name as merchant_name
       from cards c join programs p on p.id = c.program_id join merchants m on m.id = c.merchant_id
      where c.id = ?`,
    [cardId]
  );
  if (!card?.card_code || !(await cardHasPush(cardId))) return;
  const reward = card.reward_title?.trim() || 'المكافأة';
  let body: string;
  if (event === 'redeem') {
    body = `استمتع بـ${reward} 🎉 وكارتك بدأ من جديد.`;
  } else if (card.program_type === 'stamps' && card.stamps_required) {
    const left = Math.max(0, card.stamps_required - Number(card.stamps));
    body = left === 0 ? `مكافأتك جاهزة 🎁 ${reward}: اطلبها في زيارتك الجاية.` : `اتضافلك ختم ☕ معاك ${card.stamps} من ${card.stamps_required}، وفاضلك ${left} على ${reward}.`;
  } else {
    const ready = card.reward_cost_points > 0 && Number(card.points) >= card.reward_cost_points;
    body = ready ? `رصيدك ${card.points} نقطة، وتقدر تاخد ${reward} 🎁` : `رصيدك بقى ${card.points} نقطة.`;
  }
  await pushToCard(cardId, {
    title: card.merchant_name,
    body,
    url: `/card/${card.card_code}`,
    tag: `card-${cardId}`,
    icon: `/card/${card.card_code}/icon?size=192`,
  });
}
