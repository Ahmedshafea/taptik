import { one } from '@/lib/db';
import { programMarkPng } from '@/lib/wallet/stamp-image';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Fallback class logo when the merchant has no public logo of their own. */
export async function GET(request: Request) {
  const programId = new URL(request.url).searchParams.get('program') ?? '';
  const program = await one<{ background_color: string; text_color: string }>(
    'select background_color, text_color from programs where id = ?',
    [programId]
  );
  // only real programs get an image: a random id cannot make the server draw one
  if (!program) return new Response('not found', { status: 404 });

  const png = programMarkPng({
    background: program.background_color ?? '#0f172a',
    foreground: program.text_color ?? '#ffffff',
  });

  return new Response(new Uint8Array(png), {
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400, s-maxage=86400' },
  });
}
