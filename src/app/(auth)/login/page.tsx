import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { currentUser, homeForStaff } from '@/lib/auth';
import { getStaffByUserId } from '@/lib/repo';
import LoginForm from './login-form';
import { GoogleButton } from '@/components/google-button';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string; reset?: string; wait?: string }> }) {
  const t = await getTranslations('auth');
  const { error, next, reset, wait } = await searchParams;

  const user = await currentUser();
  if (user) {
    const staff = await getStaffByUserId(user.id);
    redirect(staff ? homeForStaff(staff) : '/onboarding');
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('loginTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('loginSubtitle')}</p>
      </div>

      {reset === '1' ? (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-center text-sm text-emerald-800">{t('resetDone')}</p>
      ) : null}

      <GoogleButton next={next} />

      <LoginForm error={error ?? null} next={next} wait={Math.max(1, Math.min(60, Number(wait) || 15))} />

      <p className="text-center text-sm">
        <Link href="/forgot-password" className="font-medium text-primary hover:underline">
          {t('forgotPassword')}
        </Link>
      </p>

      <p className="text-center text-sm text-muted-foreground">
        {t('noAccount')}{' '}
        <Link href="/signup" className="font-medium text-primary hover:underline">
          {t('createAccount')}
        </Link>
      </p>
    </div>
  );
}
