import { one } from '@/lib/db';
import { stampHeroPng } from '@/lib/wallet/stamp-image';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The stamp hero image Google fetches for a pass. Generated in process, one
 * stable path per program, count 0..9, so the wallet always shows the card's
 * current progress. Public on purpose: Google's servers have no session.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const programId = params.get('program') ?? '';
  const count = Math.max(0, Math.min(10, Number(params.get('count') ?? 0) || 0));

  const program = await one<{ background_color: string; text_color: string; stamps_required: number | null }>(
    'select background_color, text_color, stamps_required from programs where id = ?',
    [programId]
  );
  // only real programs get an image: a random id cannot make the server draw one
  if (!program) return new Response('not found', { status: 404 });

  const png = stampHeroPng({
    count,
    // the card image never draws more than 30 stamps, whatever the link says
    total: Math.max(1, Math.min(30, Number(params.get('total')) || program.stamps_required || 9)),
    background: program.background_color ?? '#0f172a',
    foreground: program.text_color ?? '#ffffff',
  });

  return new Response(new Uint8Array(png), {
    headers: {
      'content-type': 'image/png',
      // the CDN keeps each image for 5 minutes, so repeat fetches never reach this function
      'cache-control': 'public, max-age=300, s-maxage=300',
    },
  });
}
