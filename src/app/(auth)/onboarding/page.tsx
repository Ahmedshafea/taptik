import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { currentUser } from '@/lib/auth';
import { getMerchant, getStaffByUserId } from '@/lib/repo';
import { BranchForm, MerchantForm } from './forms';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const t = await getTranslations('onboarding');
  const locale = await getLocale();

  const user = await currentUser();
  if (!user) redirect('/login');

  const staff = await getStaffByUserId(user.id);
  const merchant = staff ? await getMerchant(staff.merchant_id) : null;

  if (merchant?.onboarding_completed) redirect('/dashboard');

  const step = merchant ? 2 : 1;

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <span
          className={`flex-1 rounded-full px-3 py-1 text-center ${
            step === 1 ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground'
          }`}
        >
          1. {t('step1')}
        </span>
        <span
          className={`flex-1 rounded-full px-3 py-1 text-center ${
            step === 2 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
          }`}
        >
          2. {t('step2')}
        </span>
      </div>

      {step === 1 ? (
        <MerchantForm defaultName={user.full_name ?? ''} locale={locale} />
      ) : (
        <BranchForm merchantName={merchant?.name ?? ''} />
      )}
    </div>
  );
}
