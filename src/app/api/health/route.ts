import { NextResponse } from 'next/server';
import { one } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Liveness check for uptime monitors. Says only whether the app works, nothing about what's behind it. */
export async function GET() {
  try {
    await one<{ ok: number }>('select 1 as ok');
    return NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[health] database check failed', error);
    return NextResponse.json({ ok: false }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
