import { cache } from 'react';
import { platformSettingValues } from './repo';
import { DEFAULT_TRIAL_DAYS } from './billing/trial';

/**
 * Subscription rules the platform admin sets from the console. Every value has
 * a default, so a fresh install works before anything is saved.
 */
export interface BillingConfig {
  /** days a shop keeps working after its plan ends */
  graceDays: number;
  /** what guests see once the grace days are over: the menu only, or nothing */
  afterGrace: 'closed' | 'menu';
  /** a trial opens the chosen plan's features, or every feature */
  trialScope: 'plan' | 'all';
  /** a trial keeps the plan's limits (branches, items...), or has none */
  trialLimits: 'plan' | 'none';
  /** the platform-wide free trial new shops start on: the switch and its days */
  trialEnabled: boolean;
  trialDays: number;
  /** days before the end when the owner is emailed, largest first */
  reminderDays: number[];
  /** days after the end (within the grace days) when the owner is emailed again, smallest first */
  afterReminderDays: number[];
  payInstapay: string;
  payVodafone: string;
  payBank: string;
  /** a PayPal address or link, sent to shops outside Egypt that pay by PayPal */
  payPaypal: string;
}

export const BILLING_KEYS = {
  graceDays: 'grace_days',
  afterGrace: 'after_grace',
  trialScope: 'trial_scope',
  trialLimits: 'trial_limits',
  trialEnabled: 'trial_enabled',
  trialDays: 'trial_days',
  reminderDays: 'reminder_days',
  afterReminderDays: 'after_reminder_days',
  payInstapay: 'pay_instapay',
  payVodafone: 'pay_vodafone',
  payBank: 'pay_bank',
  payPaypal: 'pay_paypal',
} as const;

export const DEFAULT_REMINDER_DAYS = [7, 3, 1];
/** after the end: the day after, mid-way, and the grace period's last day (7 grace days) */
export const DEFAULT_AFTER_REMINDER_DAYS = [1, 4, 7];

export function parseAfterReminderDays(raw: string | null | undefined): number[] {
  if (raw === null || raw === undefined || raw.trim() === '') return DEFAULT_AFTER_REMINDER_DAYS;
  return [...parseReminderDays(raw)].sort((a, b) => a - b);
}

export function parseReminderDays(raw: string | null | undefined): number[] {
  if (raw === null || raw === undefined || raw.trim() === '') return DEFAULT_REMINDER_DAYS;
  const days = raw
    .split(/[,\s،]+/)
    .map((part) => Math.round(Number(part)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 60);
  return [...new Set(days)].sort((a, b) => b - a);
}

function platformTrialDays(raw: string | undefined): number {
  if (!raw || raw.trim() === '') return DEFAULT_TRIAL_DAYS;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.max(0, Math.min(90, n)) : DEFAULT_TRIAL_DAYS;
}

async function readConfig(): Promise<BillingConfig> {
  const values = await platformSettingValues();
  const map = new Map(Object.values(BILLING_KEYS).map((key) => [key, (values.get(key) ?? '').trim()]));
  const grace = Number(map.get(BILLING_KEYS.graceDays) ?? '');
  return {
    graceDays: map.get(BILLING_KEYS.graceDays) && Number.isFinite(grace) ? Math.max(0, Math.min(60, Math.round(grace))) : 7,
    afterGrace: map.get(BILLING_KEYS.afterGrace) === 'menu' ? 'menu' : 'closed',
    trialScope: map.get(BILLING_KEYS.trialScope) === 'all' ? 'all' : 'plan',
    trialLimits: map.get(BILLING_KEYS.trialLimits) === 'none' ? 'none' : 'plan',
    trialEnabled: map.get(BILLING_KEYS.trialEnabled) === '1',
    trialDays: platformTrialDays(map.get(BILLING_KEYS.trialDays)),
    reminderDays: parseReminderDays(map.get(BILLING_KEYS.reminderDays)),
    afterReminderDays: parseAfterReminderDays(map.get(BILLING_KEYS.afterReminderDays)),
    payInstapay: map.get(BILLING_KEYS.payInstapay) ?? '',
    payVodafone: map.get(BILLING_KEYS.payVodafone) ?? '',
    payBank: map.get(BILLING_KEYS.payBank) ?? '',
    payPaypal: map.get(BILLING_KEYS.payPaypal) ?? '',
  };
}

/** Read once per request inside React server rendering; a fresh read elsewhere. */
export const getBillingConfig = cache(readConfig);
