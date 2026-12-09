/**
 * The free trial, decided in one place.
 *
 * The platform admin sets one system-wide trial: on or off, and how many days.
 * A plan can override it, and the override has three states:
 *
 *   blank (null)  follow the platform setting
 *   0             this plan has no trial, even when the platform trial is on
 *   n             n days on this plan
 *
 * With the platform trial off nothing gets a trial and plan overrides are
 * ignored: it is the system-wide switch the admin controls. DEFAULT_TRIAL_DAYS
 * is only the value a fresh install starts with, not a floor under a plan's 0.
 *
 * Kept out of entitlements.ts because that file reads the database and the
 * admin plan editor (a client component) needs the same rule.
 */
export const DEFAULT_TRIAL_DAYS = 7;

export interface PlatformTrial {
  enabled: boolean;
  days: number;
}

/** Where a plan's trial length came from, so the admin screens can say it in words. */
export type TrialSource = 'off' | 'platform' | 'plan' | 'none';

export interface TrialDecision {
  days: number;
  source: TrialSource;
}

const MAX_TRIAL_DAYS = 90;

function clampDays(value: number | null | undefined): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_TRIAL_DAYS, n);
}

/** The one rule: platform setting plus the plan's own value. */
export function resolveTrial(platform: PlatformTrial, planTrialDays: number | null | undefined): TrialDecision {
  if (!platform.enabled) return { days: 0, source: 'off' };
  if (planTrialDays === null || planTrialDays === undefined) {
    const days = clampDays(platform.days);
    return { days, source: days > 0 ? 'platform' : 'off' };
  }
  const days = clampDays(planTrialDays);
  return { days, source: days > 0 ? 'plan' : 'none' };
}

/** Just the number of days a new shop on this plan gets. */
export function resolveTrialDays(platform: PlatformTrial, planTrialDays: number | null | undefined): number {
  return resolveTrial(platform, planTrialDays).days;
}
