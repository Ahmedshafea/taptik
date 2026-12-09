/**
 * How long a new shop's free trial runs, from the plan the owner picked.
 *
 * The rule is the platform admin's own: a plan's trial days decide, and 0 means
 * the plan has no trial at all, so the shop starts waiting for activation the
 * way it does today. DEFAULT_TRIAL_DAYS is not a floor under a plan's 0; it only
 * fills in when there is no plan value to read at all.
 *
 * Kept out of entitlements.ts because that file reads the database, and the
 * admin plan editor (a client component) shows the same number.
 */
export const DEFAULT_TRIAL_DAYS = 7;

/** Trial days for a plan. 0 means no trial; null/undefined (no plan value) means the default. */
export function effectiveTrialDays(planTrialDays: number | null | undefined): number {
  if (planTrialDays === null || planTrialDays === undefined) return DEFAULT_TRIAL_DAYS;
  const days = Math.round(Number(planTrialDays));
  if (!Number.isFinite(days) || days <= 0) return 0;
  return Math.min(90, days);
}

/** Whether a shop on this plan starts on a trial at all. */
export function hasTrial(planTrialDays: number | null | undefined): boolean {
  return effectiveTrialDays(planTrialDays) > 0;
}
