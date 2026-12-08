import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';
import { iconPng } from '@/lib/png';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PWA icon drawn by the app itself, in the program's own colour. */
export async function GET(request: Request) {
  // each call draws an image: cap it per address (a print sheet of 60 tables stays well under)
  const limit = await hit('icon', clientIp(request.headers), { windowMs: 60_000, max: 120 });
  if (!limit.ok) return new Response('too many requests', { status: 429, headers: { 'retry-after': String(limit.retryAfter) } });
  const params = new URL(request.url).searchParams;
  const raw = Math.min(1024, Math.max(64, Number(params.get('size') ?? 192) || 192));
  const bgParam = params.get('bg') ?? '0f172a';
  const bg = /^#?[0-9a-fA-F]{3,8}$/.test(bgParam) ? `#${bgParam.replace('#', '')}` : '#0f172a';
  const png = iconPng(raw, bg);

  return new Response(new Uint8Array(png), {
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' },
  });
}
