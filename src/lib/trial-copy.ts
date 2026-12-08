import type { PlanRow } from './billing/entitlements';

/**
 * What the public pages say about the free trial, worked out from the plans'
 * own trial days. The home page and the admin's preview use the same words.
 */
export function trialSummary(plans: Pick<PlanRow, 'trial_days'>[]) {
  const trialPlans = plans.filter((plan) => plan.trial_days > 0);
  const lengths = new Set(trialPlans.map((plan) => plan.trial_days));
  const sameTrial = lengths.size === 1 ? trialPlans[0].trial_days : 0;
  const everyPlanTrial = trialPlans.length > 0 && trialPlans.length === plans.length && sameTrial > 0;
  return { trialPlans, sameTrial, everyPlanTrial, any: trialPlans.length > 0 };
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
