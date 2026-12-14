import { NextResponse } from 'next/server';
import { ADMIN_LOGIN, currentUser, SESSION_COOKIE } from '@/lib/auth';
import { deleteSession, getStaffByUserId } from '@/lib/repo';

export const dynamic = 'force-dynamic';

async function signOut(request: Request) {
  const token = request.headers.get('cookie')?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  // the platform admin goes back to the console's own sign-in page
  const user = await currentUser();
  const staff = user ? await getStaffByUserId(user.id) : null;
  if (token) await deleteSession(token);
  // only one place to go back to after signing out: an invite page (to accept it with another account)
  const form = await request.formData().catch(() => null);
  const next = String(form?.get('next') ?? '');
  const target = /^\/invite\/[A-Za-z0-9-]{8,80}$/.test(next) ? next : staff?.is_platform_admin ? ADMIN_LOGIN : '/login';
  const response = NextResponse.redirect(new URL(target, request.url), 303);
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
