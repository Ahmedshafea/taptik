import { NextResponse } from 'next/server';
import { currentUser, SESSION_COOKIE } from '@/lib/auth';
import { deleteSession } from '@/lib/repo';

export const dynamic = 'force-dynamic';

async function signOut(request: Request) {
  const token = request.headers.get('cookie')?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  if (token) await deleteSession(token);
  else await currentUser();
  const response = NextResponse.redirect(new URL('/login', request.url), 303);
  response.cookies.delete(SESSION_COOKIE);
  return response;
}

export async function POST(request: Request) {
  return signOut(request);
}

/** Signing out changes state, so GET is refused: no link or prefetch can log you out. */
export async function GET() {
  return new NextResponse('Use POST to sign out.', { status: 405, headers: { allow: 'POST' } });
}
