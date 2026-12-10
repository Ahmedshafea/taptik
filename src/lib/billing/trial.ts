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

export const MAX_TRIAL_DAYS = 90;

/**
 * What the admin's "start a trial" box offers for one shop: that shop's plan
 * trial, else the platform trial, else two weeks. A suggestion the admin can
 * change, separate from what a new shop gets on its own (resolveTrial).
 */
export const ADMIN_GRANT_DEFAULT_DAYS = 14;

export function adminGrantDays(platformDays: number, planTrialDays?: number | null): number {
  return clampDays(planTrialDays) || clampDays(platformDays) || ADMIN_GRANT_DEFAULT_DAYS;
}

/** Any day count made a whole number from 0 to MAX_TRIAL_DAYS. */
export function clampDays(value: number | null | undefined): number {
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

/**
 * Arabic-Indic (٠-٩) and Persian (۰-۹) digits as plain 0-9. A phone with an Arabic
 * keyboard types these, and a number field hands them over as an empty value,
 * which used to be read as "follow the platform" instead of the 0 the admin typed.
 */
export function normalizeDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export type PlanTrialInput = { kind: 'inherit' } | { kind: 'days'; days: number } | { kind: 'invalid' };

/**
 * What the admin typed in a plan's trial field: nothing means follow the platform,
 * a whole number from 0 to 90 is that many days (0 is no trial), anything else is
 * refused so a typo is never saved as "follow the platform".
 */
export function parsePlanTrialInput(raw: unknown): PlanTrialInput {
  const text = normalizeDigits(String(raw ?? '')).trim();
  if (text === '') return { kind: 'inherit' };
  if (!/^\d{1,3}$/.test(text)) return { kind: 'invalid' };
  const n = Number(text);
  return n > MAX_TRIAL_DAYS ? { kind: 'invalid' } : { kind: 'days', days: n };
}
