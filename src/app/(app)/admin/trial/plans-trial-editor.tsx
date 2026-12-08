'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

type Row = { id: string; name: string; days: number; on: boolean; hidden: boolean };

/** The on/off switch and the days per plan, with "same days for every plan" in one step. */
export function PlansTrialEditor({ rows, enabled }: { rows: Row[]; enabled: boolean }) {
  const t = useTranslations('admin');
  const [on, setOn] = useState(enabled);
  const [plans, setPlans] = useState(rows);
  const [all, setAll] = useState(String(rows.find((row) => row.days > 0)?.days ?? 14));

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

      <div className={on ? 'space-y-3' : 'pointer-events-none space-y-3 opacity-50'} aria-disabled={!on}>
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-muted/50 p-3">
          <label className="flex flex-col gap-1 text-xs font-medium">
            {t('trialAllDays')}
            <input value={all} onChange={(event) => setAll(event.target.value)} type="number" min={1} max={90} dir="ltr" className="h-9 w-24 rounded-md border bg-background px-2 text-sm" />
          </label>
          <button
            type="button"
            data-testid="trial-apply-all"
            onClick={() => setPlans((list) => list.map((row) => ({ ...row, on: true, days: Math.max(1, Math.min(90, Number(all) || 14)) })))}
            className="h-9 rounded-md border bg-background px-3 text-sm font-medium hover:bg-muted"
          >
            {t('trialApplyAll')}
          </button>
        </div>

        <ul className="divide-y rounded-lg border">
          {plans.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2.5" data-trial-plan={row.id}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name={`on_${row.id}`}
                  checked={row.on}
                  onChange={(event) => setPlans((list) => list.map((item) => (item.id === row.id ? { ...item, on: event.target.checked } : item)))}
                  className="h-4 w-4"
                />
                <span className="font-medium">{row.name}</span>
                {row.hidden ? <span className="text-xs text-muted-foreground">({t('planHidden')})</span> : null}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="number"
                  name={`days_${row.id}`}
                  min={1}
                  max={90}
                  dir="ltr"
                  value={row.days || ''}
                  disabled={!row.on}
                  onChange={(event) => setPlans((list) => list.map((item) => (item.id === row.id ? { ...item, days: Number(event.target.value) } : item)))}
                  className="h-9 w-20 rounded-md border bg-background px-2 text-sm disabled:opacity-40"
                />
                {t('daysWord')}
              </label>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
