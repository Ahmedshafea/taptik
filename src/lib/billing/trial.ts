/**
 * How long a new shop's free trial runs. A restaurant has to be able to try
 * ordering before it pays, and the platform admin should not be the door every
 * new shop waits behind, so signing up always starts a trial. A plan with its
 * own trial_days wins over this default.
 *
 * Kept out of entitlements.ts because that file reads the database, and the
 * admin plan editor (a client component) shows the same number.
 */
export const DEFAULT_TRIAL_DAYS = 7;

export function effectiveTrialDays(planTrialDays: number | null | undefined): number {
  const days = Math.round(Number(planTrialDays ?? 0));
  return days > 0 ? days : DEFAULT_TRIAL_DAYS;
}
