import { getCardByCode } from '@/lib/repo';
import { TAPTIK_ICON } from '@/lib/card-icon';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** One manifest per card, so the installed icon opens that card. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = await getCardByCode(code);
  if (!found) return new Response('{}', { status: 404, headers: { 'content-type': 'application/manifest+json' } });

  const bg = found.program.background_color.replace('#', '');
  const logo = found.program.logo_url || found.merchant.logo_url || '';
  const version = encodeURIComponent(`${bg}-${logo.split('/').pop() ?? ''}`.slice(0, 80));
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
    // the shop's logo when it has one (the address changes with the logo, so phones fetch the new one)
    // without a logo, TapTik's own icon
    icons: logo
      ? [192, 512].map((size) => ({ src: `/card/${code}/icon?size=${size}&v=${version}`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' }))
      : [{ src: TAPTIK_ICON, sizes: '512x512', type: 'image/png', purpose: 'any' }],
  };

  return new Response(JSON.stringify(manifest), {
    headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-store' },
  });
}
