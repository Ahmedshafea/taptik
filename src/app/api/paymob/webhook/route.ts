import { handleCallback } from '@/lib/billing/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Paymob "processed" and "card token" callbacks. Public on purpose (Paymob calls it), so the
 * HMAC is the only thing that lets a payload do anything: it is verified before the body is used.
 * It only reaches this app from Paymob when the app has a public https domain.
 */
export async function POST(request: Request) {
  const hmac = new URL(request.url).searchParams.get('hmac');
  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: 'bad_json' }, { status: 400 });
  }
  const result = await handleCallback(payload, hmac);
  return Response.json(result.body, { status: result.status });
}
