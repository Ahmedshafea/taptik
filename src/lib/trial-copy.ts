import { resolveTrialDays, type PlatformTrial } from './billing/trial';
import type { PlanRow } from './billing/entitlements';

/**
 * What the public pages say about the free trial, worked out from the platform
 * trial setting and each plan's override through the one rule in
 * lib/billing/trial. The home page, the pricing cards and the admin's preview
 * use the same words, so nothing promises a trial the system will not give.
 */
export function trialSummary(plans: Pick<PlanRow, 'trial_days'>[], platform: PlatformTrial) {
  const days = plans.map((plan) => resolveTrialDays(platform, plan.trial_days));
  const lengths = new Set(days);
  const sameTrial = lengths.size === 1 ? days[0] : 0;
  const everyPlanTrial = plans.length > 0 && sameTrial > 0;
  return { trialPlans: plans.filter((_, index) => days[index] > 0), sameTrial, everyPlanTrial, any: days.some((n) => n > 0) };
}

type T = (key: string, values?: Record<string, number>) => string;

/** Button and note texts for the home page (the admin's own texts win when set). */
export function trialTexts(plans: Pick<PlanRow, 'trial_days'>[], platform: PlatformTrial, t: T) {
  const { sameTrial, everyPlanTrial, any } = trialSummary(plans, platform);
  return {
    cta: !any ? t('hero.ctaPrimary') : sameTrial ? t('hero.ctaTrial', { n: sameTrial }) : t('hero.ctaTrialAny'),
    heroNote: everyPlanTrial ? t('hero.noteTrial', { n: sameTrial }) : any ? t('hero.noteTrialSome') : t('hero.note'),
    pricingNote: everyPlanTrial ? t('pricing.noteTrial', { n: sameTrial }) : t('pricing.note'),
  };
}
