import { requireApp } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** One manifest for the cashier screen, so it installs on its own scope. */
export async function GET() {
  const { merchant } = await requireApp();

  const manifest = {
    name: `تسجيل النقاط - ${merchant.name}`,
    short_name: 'النقاط',
    description: `تسجيل نقاط الولاء - ${merchant.name}`,
    start_url: '/cashier',
    scope: '/cashier',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0f172a',
    theme_color: '#0f172a',
    dir: 'rtl',
    lang: 'ar',
    icons: [
      { src: '/api/icon?size=192&bg=0f172a', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/api/icon?size=512&bg=0f172a', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/api/icon?size=512&bg=0f172a', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };

  return new Response(JSON.stringify(manifest), {
    headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-store' },
  });
}
