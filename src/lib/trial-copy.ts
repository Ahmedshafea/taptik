import { effectiveTrialDays, type PlanRow } from './billing/entitlements';

/**
 * What the public pages say about the free trial, worked out from the plans'
 * own trial days. The home page and the admin's preview use the same words.
 */
export function trialSummary(plans: Pick<PlanRow, 'trial_days'>[]) {
  // a plan with no trial days of its own still starts on the default trial, so
  // the public pages must count it as a trial plan or they promise the wrong thing
  const days = plans.map((plan) => effectiveTrialDays(plan.trial_days));
  const lengths = new Set(days);
  const sameTrial = lengths.size === 1 ? days[0] : 0;
  const everyPlanTrial = plans.length > 0 && sameTrial > 0;
  return { trialPlans: plans.filter((_, index) => days[index] > 0), sameTrial, everyPlanTrial, any: days.some((n) => n > 0) };
}

type T = (key: string, values?: Record<string, number>) => string;

/** Button and note texts for the home page (the admin's own texts win when set). */
export function trialTexts(plans: Pick<PlanRow, 'trial_days'>[], t: T) {
  const { sameTrial, everyPlanTrial, any } = trialSummary(plans);
  return {
    cta: !any ? t('hero.ctaPrimary') : sameTrial ? t('hero.ctaTrial', { n: sameTrial }) : t('hero.ctaTrialAny'),
    heroNote: everyPlanTrial ? t('hero.noteTrial', { n: sameTrial }) : any ? t('hero.noteTrialSome') : t('hero.note'),
    pricingNote: everyPlanTrial ? t('pricing.noteTrial', { n: sameTrial }) : t('pricing.note'),
  };
}
