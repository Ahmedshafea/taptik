'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { MENU_ICON_GROUPS, MENU_ICONS } from '@/lib/menu-icons';

/**
 * A grid of food and drink icons; the chosen key goes in a hidden input.
 * With `allowNone`, an extra tile means "no icon of its own" (an item then
 * shows its section's icon).
 */
export function IconPicker({
  name = 'icon',
  defaultValue,
  allowNone = false,
  noneLabel,
  label,
}: {
  name?: string;
  defaultValue?: string | null;
  allowNone?: boolean;
  noneLabel?: string;
  label: string;
}) {
  const t = useTranslations('menu');
  const labels = t.raw('icons') as Record<string, string>;
  const groups = t.raw('iconGroups') as Record<string, string>;
  const [value, setValue] = useState<string>(defaultValue ?? (allowNone ? '' : 'other'));
  const [open, setOpen] = useState(false);
  const current = MENU_ICONS.find((entry) => entry.key === value);
  const CurrentIcon = current?.Icon;

  return (
    <div className="field">
      <span className="text-sm font-medium">{label}</span>
      <input type="hidden" name={name} value={value} />
      <button
        type="button"
        onClick={() => setOpen((shown) => !shown)}
        aria-expanded={open}
        className="flex h-10 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm hover:bg-muted"
      >
        <span className="grid h-7 w-7 place-items-center rounded-md bg-primary/10 text-primary">
          {CurrentIcon ? <CurrentIcon className="h-4 w-4" aria-hidden /> : <span className="text-xs">–</span>}
        </span>
        <span className="flex-1 text-start">{current ? labels[current.key] ?? current.key : noneLabel}</span>
        <span className="text-xs text-muted-foreground">{open ? '▲' : '▼'}</span>
      </button>
      {open ? (
        <div className="mt-2 max-h-72 space-y-3 overflow-y-auto rounded-lg border bg-background p-2" role="listbox" aria-label={label}>
          {allowNone ? (
            <button
              type="button"
              role="option"
              aria-selected={value === ''}
              onClick={() => {
                setValue('');
                setOpen(false);
              }}
              className={`w-full rounded-md border px-3 py-2 text-start text-xs ${value === '' ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-muted'}`}
            >
              {noneLabel}
            </button>
          ) : null}
          {MENU_ICON_GROUPS.map((group) => (
            <div key={group}>
              <p className="mb-1 text-[11px] font-semibold text-muted-foreground">{groups[group]}</p>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1">
                {MENU_ICONS.filter((entry) => entry.group === group).map(({ key, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    role="option"
                    aria-selected={value === key}
                    title={labels[key] ?? key}
                    aria-label={labels[key] ?? key}
                    data-icon={key}
                    onClick={() => {
                      setValue(key);
                      setOpen(false);
                    }}
                    className={`grid h-10 place-items-center rounded-md border ${value === key ? 'border-primary bg-primary/10 text-primary' : 'border-transparent hover:bg-muted'}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
