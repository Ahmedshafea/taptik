import { cardIconPng, TAPTIK_ICON } from '@/lib/card-icon';
import { menuAppInfo } from '@/lib/menu-app';
import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The menu app's icon: the shop's logo on its colour, or TapTik's. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const limit = await hit('icon', clientIp(request.headers), { windowMs: 60_000, max: 120 });
  if (!limit.ok) return new Response('too many requests', { status: 429 });
  const { slug } = await params;
  const info = await menuAppInfo(slug);
  if (!info) return new Response('not found', { status: 404 });
  const size = Math.min(1024, Math.max(64, Number(new URL(request.url).searchParams.get('size') ?? 192) || 192));
  const png = await cardIconPng(size, info.brand, info.logo || null);
  if (!png) return Response.redirect(new URL(TAPTIK_ICON, request.url), 302);
  return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
}
