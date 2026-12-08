import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';
import { qrPng } from '@/lib/png';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function hex(value: string | null, fallback: string) {
  if (!value) return fallback;
  return /^#?[0-9a-fA-F]{3,8}$/.test(value) ? (value.startsWith('#') ? value : `#${value}`) : fallback;
}

/** QR image generated inside the app: no external QR service is called. */
export async function GET(request: Request) {
  // each call draws an image: cap it per address (a print sheet of 60 tables stays well under)
  const limit = await hit('qr', clientIp(request.headers), { windowMs: 60_000, max: 300 });
  if (!limit.ok) return new Response('too many requests', { status: 429, headers: { 'retry-after': String(limit.retryAfter) } });
  const params = new URL(request.url).searchParams;
  const text = params.get('text') ?? '';
  if (!text || text.length > 800) return new Response('text required', { status: 400 });

  const size = Math.min(1024, Math.max(120, Number(params.get('size') ?? 512) || 512));
  const png = qrPng(text, {
    size,
    margin: Number(params.get('margin') ?? 4) || 4,
    dark: hex(params.get('dark'), '#000000'),
    light: hex(params.get('light'), '#ffffff'),
  });

  return new Response(new Uint8Array(png), {
    headers: {
      'content-type': 'image/png',
      'cache-control': 'public, max-age=86400',
      'content-disposition': params.get('download')
        ? `attachment; filename="${params.get('download')!.replace(/[^a-zA-Z0-9._-]/g, '')}"`
        : 'inline',
    },
  });
}
