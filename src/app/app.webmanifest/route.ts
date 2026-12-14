export const dynamic = 'force-static';

/** TapTik itself (the shop's dashboard) as an installable app. */
export function GET() {
  const manifest = {
    id: '/dashboard',
    name: 'TapTik',
    short_name: 'TapTik',
    description: 'إدارة المطعم: الطلبات، المنيو، الولاء، والتقارير',
    start_url: '/dashboard?source=app',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#ffffff',
    theme_color: '#0f5c4f',
    dir: 'rtl',
    lang: 'ar',
    icons: [{ src: '/brand/taptik-favicon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
  };
  return new Response(JSON.stringify(manifest), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=86400' } });
}
