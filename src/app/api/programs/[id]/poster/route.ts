import { appContextOrNull } from '@/lib/auth';
import { buildPosterPdf } from '@/lib/poster';
import { rewardSummary } from '@/lib/program-text';
import { getProgramById, joinUrlFor } from '@/lib/repo';
import { logoForPdf } from '@/lib/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Print-ready poster for one program: A5 poster or a folding table stand.
 * Requires a signed-in owner/manager of that merchant; the PDF is built here,
 * in process, with pdf-lib.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await appContextOrNull();
  if (!context) return new Response('unauthorized', { status: 401 });
  if (context.staff.role === 'cashier') return new Response('forbidden', { status: 403 });

  const { id } = await params;
  const program = await getProgramById(context.merchant.id, id);
  if (!program) return new Response('not found', { status: 404 });

  const url = new URL(request.url);
  const format = url.searchParams.get('format') === 'stand' ? 'stand' : 'a5';
  const locale = url.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const joinUrl = await joinUrlFor(program.slug);

  const pdf = await buildPosterPdf({
    format,
    merchantName: context.merchant.name,
    programName: program.name,
    rewardText: rewardSummary(program, locale, context.merchant.currency),
    termsText: program.terms,
    joinUrl,
    background: program.background_color,
    textColor: program.text_color,
    logo: await logoForPdf(program.logo_url ?? context.merchant.logo_url),
  });

  const name = `loyalty-${format}-${(program.slug ?? 'program').replace(/[^a-zA-Z0-9-]/g, '')}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  });
}
