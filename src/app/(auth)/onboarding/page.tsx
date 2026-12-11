import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { currentUser } from '@/lib/auth';
import { completeOnboarding, ensureDefaultBranch, getMerchant, getStaffByUserId, listPlansAdmin } from '@/lib/repo';
import { listPlans, planLabel } from '@/lib/billing/entitlements';
import { resolveTrialDays } from '@/lib/billing/trial';
import { getPaymobConfig } from '@/lib/billing/paymob';
import { getBillingConfig } from '@/lib/platform-config';
import { planPoints } from '@/lib/plan-points';
import { CURRENCIES } from '@/lib/countries';
import { MerchantForm } from './forms';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const t = await getTranslations('onboarding');
  const locale = await getLocale();
  const wantedPlan = (await searchParams).plan ?? null;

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

  // the plans to pick from, with prices in every currency and the same lists as the landing page
  const plans = await listPlans();
  const billing = await getBillingConfig();
  const platformTrial = { enabled: billing.trialEnabled, days: billing.trialDays };
  const priced = await listPlansAdmin(CURRENCIES);
  const choices = await Promise.all(
    plans.map(async (plan) => ({
      id: plan.id,
      name: planLabel(plan, locale),
      trialDays: resolveTrialDays(platformTrial, plan.trial_days),
      featured: plan.is_featured,
      prices: priced.find((row) => row.id === plan.id)?.prices ?? {},
      points: await planPoints(plan),
    }))
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>
      <MerchantForm
        defaultName={user.full_name ?? ''}
        locale={locale}
        plans={choices}
        payOnline={(await getPaymobConfig()).mode === 'live'}
        // picked on the pricing section: already chosen here
        initialPlan={choices.some((plan) => plan.id === wantedPlan) ? wantedPlan : null}
      />
    </div>
  );
}
