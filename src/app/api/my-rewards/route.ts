import { NextResponse } from 'next/server';
import { getPublicMenu } from '@/lib/repo';
import { rewardsForCard } from '@/lib/order-reward';
import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The rewards the card saved on this phone can use in the cart. The card's secret code is
 * the key (the same one its page opens with); nothing comes back for a card of another shop.
 */
export async function POST(request: Request) {
  const limit = await hit('my-rewards', clientIp(request.headers), { windowMs: 60_000, max: 30 });
  if (!limit.ok) return NextResponse.json({ rewards: null }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { slug?: unknown; code?: unknown };
  const menu = await getPublicMenu(String(body.slug ?? '').slice(0, 120));
  if (!menu) return NextResponse.json({ rewards: null }, { status: 404 });
  const found = await rewardsForCard(menu.merchant.id, String(body.code ?? ''));
  return NextResponse.json(
    found ? { rewards: { unit: found.unit, available: found.available, name: found.customerName, choices: found.rewards } } : { rewards: null },
    { headers: { 'cache-control': 'no-store' } }
  );
}
