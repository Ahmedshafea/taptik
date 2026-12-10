import * as Sentry from '@sentry/nextjs';
import { hit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');

/**
 * Browser errors, sent by src/lib/report-client-error.ts, passed on to Sentry.
 * Public on purpose (guests' phones report too), so it is rate limited per
 * address and accepts only a small JSON body.
 */
export async function POST(request: Request) {
  const limit = await hit('client-error', clientIp(request.headers), { windowMs: 60_000, max: 20, dayMax: 200 });
  if (!limit.ok) return new Response(null, { status: 429 });

  const raw = await request.text();
  if (raw.length > 6_000) return new Response(null, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return new Response(null, { status: 400 });
  }

  const error = new Error(text(body.message, 500) || 'Browser error');
  error.name = text(body.name, 100) || 'Error';
  error.stack = text(body.stack, 4_000) || undefined;

  Sentry.withScope((scope) => {
    scope.setTag('runtime', 'browser');
    scope.setTag('source', text(body.source, 40));
    scope.setTag('page', text(body.path, 300));
    const digest = text(body.digest, 100);
    if (digest) scope.setTag('digest', digest);
    scope.setContext('browser', { userAgent: text(request.headers.get('user-agent'), 300) });
    Sentry.captureException(error);
  });
  return new Response(null, { status: 204 });
}
