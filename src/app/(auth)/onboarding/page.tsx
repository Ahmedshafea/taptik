import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { currentUser } from '@/lib/auth';
import { completeOnboarding, ensureDefaultBranch, getMerchant, getStaffByUserId } from '@/lib/repo';
import { MerchantForm } from './forms';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const t = await getTranslations('onboarding');
  const locale = await getLocale();

  const user = await currentUser();
  if (!user) redirect('/login');

  const staff = await getStaffByUserId(user.id);
  const merchant = staff ? await getMerchant(staff.merchant_id) : null;

  if (merchant?.onboarding_completed) redirect('/dashboard');

  // Accounts made before onboarding became one step can be left half done:
  // finish them here instead of asking for a branch.
  if (merchant) {
    await ensureDefaultBranch(merchant.id);
    await completeOnboarding(merchant.id);
    redirect('/dashboard');
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>
      <MerchantForm defaultName={user.full_name ?? ''} locale={locale} />
    </div>
  );
}
