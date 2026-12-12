import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { currentUser, homeForStaff } from '@/lib/auth';
import { getStaffByUserId } from '@/lib/repo';
import SignupForm from './signup-form';
import { GoogleButton } from '@/components/google-button';
import { cleanPlanId } from '@/lib/billing/plan-id';

export const dynamic = 'force-dynamic';

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const t = await getTranslations('auth');
  const plan = cleanPlanId((await searchParams).plan);

  const user = await currentUser();
  if (user) {
    const staff = await getStaffByUserId(user.id);
    redirect(staff ? homeForStaff(staff) : plan ? `/onboarding?plan=${plan}` : '/onboarding');
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('signupTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('signupSubtitle')}</p>
      </div>

      <GoogleButton plan={plan} />

      <SignupForm plan={plan} />

      <p className="text-center text-sm text-muted-foreground">
        {t('haveAccount')}{' '}
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('goLogin')}
        </Link>
      </p>
    </div>
  );
}
