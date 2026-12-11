import { NextResponse } from 'next/server';
import { appContextOrNull } from '@/lib/auth';
import { one } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Test-only probe (E2E_SCOPE_PROBE=1, never set in production): says whether a
 * signed-in request really runs its queries limited to the caller's shop. The
 * scope relies on a Next internal (see db.ts); this lets CI catch a Next update
 * that breaks it before it is deployed.
 */
export async function GET() {
  if (process.env.E2E_SCOPE_PROBE !== '1') return new NextResponse('not found', { status: 404 });
  const context = await appContextOrNull();
  if (!context) return NextResponse.json({ error: 'sign in' }, { status: 401 });
  const row = await one<{ scope: string | null }>("select nullif(current_setting('app.merchant_id', true), '') as scope");
  return NextResponse.json({ merchant: context.merchant.id, scope: row?.scope ?? null, scoped: row?.scope === context.merchant.id });
}
