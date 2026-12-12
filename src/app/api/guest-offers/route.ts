import { NextResponse } from 'next/server';
import { getPublicMenu, guestHistory, normalizePhone } from '@/lib/repo';
import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';
import { offerFitsGuest } from '@/lib/order-offers';
import { isValidPhone } from '@/lib/phone';

/**
 * Which of a menu's targeted offers fit the phone number the guest typed, so the
 * cart can show the discount before the order is sent (the order is priced again
 * on the server). Only offer ids come back, never the number's history, and the
 * lookups are rate limited.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { slug?: unknown; phone?: unknown };
  const slug = String(body.slug ?? '').slice(0, 80);
  const raw = String(body.phone ?? '').trim().slice(0, 30);
  const limit = await hit('guest-offers', `${clientIp(request.headers)}|${slug}`, { windowMs: 60_000, max: 10, dayMax: 120 });
  if (!limit.ok) return NextResponse.json({ ids: [] }, { status: 429 });

  const menu = await getPublicMenu(slug);
  if (!menu) return NextResponse.json({ ids: [] }, { status: 404 });
  const targeted = (menu.order_offers ?? []).filter((offer) => (offer.audience ?? 'all') !== 'all');
  const phone = normalizePhone(raw);
  if (targeted.length === 0 || !isValidPhone(menu.merchant.country, phone)) return NextResponse.json({ ids: [] });

  const history = await guestHistory(menu.merchant.id, menu.merchant.country ?? null, phone);
  return NextResponse.json(
    { ids: targeted.filter((offer) => offerFitsGuest(offer, history)).map((offer) => offer.id) },
    { headers: { 'cache-control': 'no-store' } }
  );
}
