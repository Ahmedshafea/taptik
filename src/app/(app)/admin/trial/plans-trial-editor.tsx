'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { normalizeDigits, resolveTrial, type PlatformTrial } from '@/lib/billing/trial';

type Row = { id: string; name: string; hidden: boolean; override: number | null };

/**
 * The platform-wide trial (on/off and days) and each plan's override, with the
 * result shown in words as it changes. Blank on a plan follows the platform
 * setting, 0 means no trial on that plan, a number is that many days.
 */
export function PlansTrialEditor({ rows, platform }: { rows: Row[]; platform: PlatformTrial }) {
  const t = useTranslations('admin');
  const [on, setOn] = useState(platform.enabled);
  const [days, setDays] = useState(String(platform.days || 7));
  const [overrides, setOverrides] = useState<Record<string, number | null>>(
    Object.fromEntries(rows.map((row) => [row.id, row.override]))
  );
  const [all, setAll] = useState(String(platform.days || 7));

  const platformValue: PlatformTrial = { enabled: on, days: Math.max(0, Math.min(90, Number(days) || 0)) };

  const resolvedText = (id: string) => {
    const decision = resolveTrial(platformValue, overrides[id]);
    if (decision.source === 'plan') return t('trialResolvedPlan', { n: decision.days });
    if (decision.source === 'platform') return t('trialResolvedPlatform', { n: decision.days });
    if (decision.source === 'none') return t('trialNoneShort');
    return t('trialOffShort');
  };

  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-4" data-testid="trial-switch">
        <span>
          <span className="block text-sm font-semibold">{t('trialSwitch')}</span>
          <span className="block text-xs text-muted-foreground">{t('trialSwitchHelp')}</span>
        </span>
        <span className="relative inline-flex h-7 w-12 shrink-0 items-center">
          <input type="checkbox" name="enabled" checked={on} onChange={(event) => setOn(event.target.checked)} className="peer sr-only" />
          <span className="absolute inset-0 rounded-full bg-muted transition peer-checked:bg-primary" />
          <span className="absolute start-1 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5" />
        </span>
      </label>

      <div className={on ? 'space-y-3' : 'space-y-3 opacity-60'} aria-disabled={!on}>
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-muted/50 p-3">
          <label className="flex flex-col gap-1 text-xs font-medium">
            {t('trialPlatformDays')}
            <input
              name="days"
              value={days}
              onChange={(event) => setDays(event.target.value)}
              type="number"
              min={1}
              max={90}
              dir="ltr"
              data-testid="trial-platform-days"
              className="h-9 w-24 rounded-md border bg-background px-2 text-sm"
            />
          </label>
          <p className="max-w-md text-xs text-muted-foreground">{t('trialPlatformHelp')}</p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-medium">
            {t('trialAllDays')}
            <input value={all} onChange={(event) => setAll(event.target.value)} type="number" min={1} max={90} dir="ltr" className="h-9 w-24 rounded-md border bg-background px-2 text-sm" />
          </label>
          <button
            type="button"
            data-testid="trial-apply-all"
            onClick={() => setOverrides(Object.fromEntries(rows.map((row) => [row.id, Math.max(1, Math.min(90, Number(all) || 7))])))}
            className="h-9 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted"
          >
            {t('trialApplyAll')}
          </button>
          <button
            type="button"
            data-testid="trial-clear-all"
            onClick={() => setOverrides(Object.fromEntries(rows.map((row) => [row.id, null])))}
            className="h-9 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted"
          >
            {t('trialClearAll')}
          </button>
          <p className="hint-text max-w-sm">{t('trialOverrideHint')}</p>
        </div>

        <ul className="divide-y rounded-lg border">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5" data-trial-plan={row.id}>
              <span className="flex items-center gap-2 text-sm">
                <span className="font-medium">{row.name}</span>
                {row.hidden ? <span className="text-xs text-muted-foreground">({t('planHidden')})</span> : null}
              </span>
              <span className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    name={`plan_days_${row.id}`}
                    maxLength={3}
                    dir="ltr"
                    value={overrides[row.id] ?? ''}
                    placeholder={t('trialInheritPlaceholder')}
                    data-testid={`trial-override-${row.id}`}
                    onChange={(event) => {
                      // Arabic-Indic digits count as digits; anything else is dropped as it is typed
                      const digits = normalizeDigits(event.target.value).replace(/\D/g, '');
                      setOverrides((list) => ({ ...list, [row.id]: digits === '' ? null : Math.min(90, Number(digits)) }));
                    }}
                    className="h-9 w-24 rounded-md border bg-background px-2 text-sm"
                  />
                  {t('daysWord')}
                </label>
                <span className="min-w-28 text-xs text-muted-foreground" data-testid={`trial-resolved-${row.id}`}>
                  {resolvedText(row.id)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
