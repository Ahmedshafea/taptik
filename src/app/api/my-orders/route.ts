import { NextResponse } from 'next/server';
import { guestOrdersByTokens } from '@/lib/repo';
import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Where the orders this phone remembers stand now, for the «your order» bar and
 * «my orders» on the menu. The guest sends the tracking tokens their own orders gave
 * them; nothing is found without one.
 */
export async function POST(request: Request) {
  const limit = await hit('my-orders', clientIp(request.headers), { windowMs: 60_000, max: 30 });
  if (!limit.ok) return NextResponse.json({ orders: [] }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { slug?: unknown; tokens?: unknown };
  const slug = String(body.slug ?? '').slice(0, 120);
  const tokens = Array.isArray(body.tokens) ? body.tokens.map(String).slice(0, 20) : [];
  const orders = await guestOrdersByTokens(slug, tokens);
  return NextResponse.json({ orders }, { headers: { 'cache-control': 'no-store' } });
}
