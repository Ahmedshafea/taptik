import { getCardByCode } from '@/lib/repo';
import { cardIconPng, TAPTIK_ICON } from '@/lib/card-icon';
import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The installed card's icon: the shop's logo on the card's colour (card-icon.ts). */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const limit = await hit('icon', clientIp(request.headers), { windowMs: 60_000, max: 120 });
  if (!limit.ok) return new Response('too many requests', { status: 429, headers: { 'retry-after': String(limit.retryAfter) } });
  const { code } = await params;
  const found = await getCardByCode(code);
  if (!found) return new Response('not found', { status: 404 });
  const size = Math.min(1024, Math.max(64, Number(new URL(request.url).searchParams.get('size') ?? 192) || 192));
  const png = await cardIconPng(size, `#${found.program.background_color.replace('#', '')}`, found.program.logo_url || found.merchant.logo_url);
  if (!png) return Response.redirect(new URL(TAPTIK_ICON, request.url), 302);
  return new Response(new Uint8Array(png), {
    // the manifest names the logo in the address (?v=), so a new logo is a new address
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' },
  });
}
