import { NextResponse } from 'next/server';
import { getCardByCode } from '@/lib/repo';
import { deletePushSubscription, pushConfigured, savePushSubscription } from '@/lib/push';
import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PUSH_HOST = /^https:\/\/[a-z0-9.-]+(:\d+)?\//i;

/** The card page's «turn on notifications»: keeps this phone's subscription for the card. */
export async function POST(request: Request) {
  const limit = await hit('push', clientIp(request.headers), { windowMs: 60_000, max: 10 });
  if (!limit.ok) return NextResponse.json({ ok: false }, { status: 429 });
  if (!pushConfigured()) return NextResponse.json({ ok: false, error: 'not_configured' }, { status: 409 });
  const body = (await request.json().catch(() => ({}))) as {
    code?: unknown;
    subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  };
  const endpoint = String(body.subscription?.endpoint ?? '');
  const p256dh = String(body.subscription?.keys?.p256dh ?? '');
  const auth = String(body.subscription?.keys?.auth ?? '');
  if (!PUSH_HOST.test(endpoint) || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) {
    return NextResponse.json({ ok: false, error: 'invalid' }, { status: 400 });
  }
  const found = await getCardByCode(String(body.code ?? ''));
  if (!found) return NextResponse.json({ ok: false, error: 'card_not_found' }, { status: 404 });
  await savePushSubscription(found.card.merchant_id, found.card.id, { endpoint, keys: { p256dh, auth } });
  return NextResponse.json({ ok: true });
}

/** Turning notifications off on the card page. */
export async function DELETE(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { endpoint?: unknown };
  const endpoint = String(body.endpoint ?? '');
  if (PUSH_HOST.test(endpoint)) await deletePushSubscription(endpoint);
  return NextResponse.json({ ok: true });
}
