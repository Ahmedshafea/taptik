import { NextResponse } from 'next/server';
import { one } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Liveness check for uptime monitors: confirms the app can reach the database. */
export async function GET() {
  try {
    await one<{ ok: number }>('select 1 as ok');
    return NextResponse.json({ ok: true, db: 'up' }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[health] database check failed', error);
    return NextResponse.json({ ok: false, db: 'down' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
