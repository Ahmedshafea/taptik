'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { RewardGives } from '@/lib/reward-gives';

export interface MenuChoice {
  sections: { id: string; name: string; items: { id: string; name: string }[] }[];
}

/**
 * «What does the guest get?» for one reward: nothing set (the cashier hands it over), a
 * menu item free, any item of a section free, a percentage off or an amount off. Set,
 * the guest can use the reward in their cart when ordering.
 */
export function RewardGivesFields({ initial, menu, currency }: { initial: RewardGives; menu: MenuChoice; currency: string }) {
  const t = useTranslations('programs.gives');
  const [kind, setKind] = useState<string>(initial?.kind ?? '');
  const [item, setItem] = useState(initial?.kind === 'item' ? initial.item_id : '');
  const [section, setSection] = useState(initial?.kind === 'section' ? initial.section_id : '');
  const [value, setValue] = useState(initial && (initial.kind === 'percent' || initial.kind === 'amount') ? String(initial.value) : '');

  return (
    <div className="space-y-1.5 rounded-md bg-muted/40 p-2" data-testid="reward-gives">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">{t('label')}</span>
        <select name="reward_gives_kind" value={kind} onChange={(event) => setKind(event.target.value)} className="input h-8 w-auto text-xs" data-testid="reward-gives-kind">
          <option value="">{t('none')}</option>
          <option value="item">{t('item')}</option>
          <option value="section">{t('section')}</option>
          <option value="percent">{t('percent')}</option>
          <option value="amount">{t('amount', { currency })}</option>
        </select>
        <select
          name="reward_gives_item"
          value={item}
          onChange={(event) => setItem(event.target.value)}
          className={`input h-8 w-auto max-w-[14rem] text-xs ${kind === 'item' ? '' : 'hidden'}`}
          data-testid="reward-gives-item"
        >
          <option value="">{t('pickItem')}</option>
          {menu.sections.map((group) => (
            <optgroup key={group.id} label={group.name}>
              {group.items.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <select
          name="reward_gives_section"
          value={section}
          onChange={(event) => setSection(event.target.value)}
          className={`input h-8 w-auto max-w-[14rem] text-xs ${kind === 'section' ? '' : 'hidden'}`}
          data-testid="reward-gives-section"
        >
          <option value="">{t('pickSection')}</option>
          {menu.sections.map((group) => (
            <option key={group.id} value={group.id}>{group.name}</option>
          ))}
        </select>
        <input
          name="reward_gives_value"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          inputMode="decimal"
          dir="ltr"
          placeholder={kind === 'percent' ? '10' : '50'}
          className={`input h-8 w-20 text-xs ${kind === 'percent' || kind === 'amount' ? '' : 'hidden'}`}
          data-testid="reward-gives-value"
        />
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t(kind ? 'hintSet' : 'hintNone')}</p>
    </div>
  );
}
