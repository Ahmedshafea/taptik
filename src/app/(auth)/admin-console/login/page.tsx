import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { currentUser, homeForStaff } from '@/lib/auth';
import { getStaffByUserId } from '@/lib/repo';
import LoginForm from '../../login/login-form';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The platform console's own sign-in: platform admins only, password (and code) only. */
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; wait?: string }>;
}) {
  const t = await getTranslations('auth');
  const { error, next, wait } = await searchParams;

  const user = await currentUser();
  if (user) {
    const staff = await getStaffByUserId(user.id);
    redirect(staff ? homeForStaff(staff) : '/onboarding');
  }

  return (
    <div className="space-y-5" data-testid="admin-login">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('adminLoginTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('adminLoginSubtitle')}</p>
      </div>

      <LoginForm error={error ?? null} next={next} portal="admin" wait={Math.max(1, Math.min(60, Number(wait) || 15))} />

      <p className="text-center text-sm">
        <Link href="/forgot-password" className="font-medium text-primary hover:underline">
          {t('forgotPassword')}
        </Link>
      </p>
    </div>
  );
}
