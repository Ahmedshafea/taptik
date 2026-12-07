import { getCardByCode } from '@/lib/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** One manifest per card, so the installed icon opens that card. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = await getCardByCode(code);
  if (!found) return new Response('{}', { status: 404, headers: { 'content-type': 'application/manifest+json' } });

  const bg = found.program.background_color.replace('#', '');
  const manifest = {
    name: `${found.merchant.name} - ${found.program.name}`,
    short_name: found.merchant.name.slice(0, 14),
    description: found.program.name,
    start_url: `/card/${code}`,
    scope: `/card/${code}`,
    display: 'standalone',
    orientation: 'portrait',
    background_color: `#${bg}`,
    theme_color: `#${bg}`,
    dir: 'rtl',
    lang: 'ar',
    icons: [
      { src: `/api/icon?size=192&bg=${bg}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `/api/icon?size=512&bg=${bg}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };

  return new Response(JSON.stringify(manifest), {
    headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-store' },
  });
}
