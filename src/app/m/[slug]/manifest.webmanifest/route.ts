import { menuAppInfo } from '@/lib/menu-app';
import { TAPTIK_ICON } from '@/lib/card-icon';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The restaurant's menu as an installable app: its own name, colour, logo and scope. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const info = await menuAppInfo(slug);
  if (!info) return new Response('not found', { status: 404 });
  const icons = info.logo
    ? [192, 512].map((size) => ({ src: `${info.slugPath}/icon?size=${size}&v=${info.iconVersion}`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' }))
    : [{ src: TAPTIK_ICON, sizes: '512x512', type: 'image/png', purpose: 'any' }];
  const manifest = {
    // the scope's path is the app's identity: one app per branch menu
    id: info.slugPath,
    name: info.name,
    short_name: info.name.slice(0, 24),
    description: `منيو ${info.name}`,
    start_url: `${info.slugPath}?source=app`,
    scope: `${info.slugPath}`,
    display: 'standalone',
    orientation: 'portrait',
    background_color: info.background,
    theme_color: info.brand,
    dir: 'rtl',
    lang: 'ar',
    icons,
  };
  return new Response(JSON.stringify(manifest), {
    headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=3600' },
  });
}
