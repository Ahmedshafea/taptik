'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';

type Item = { key: number; q: string; a: string };

/** Questions and answers as plain inputs; rows can be added, removed and moved. */
export function FaqEditor({ initial, dir }: { initial: { q: string; a: string }[]; dir: 'rtl' | 'ltr' }) {
  const t = useTranslations('admin');
  const [items, setItems] = useState<Item[]>(initial.map((item, index) => ({ ...item, key: index })));
  const [next, setNext] = useState(initial.length);

  const update = (key: number, patch: Partial<Item>) => setItems((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  const move = (index: number, by: number) =>
    setItems((list) => {
      const copy = [...list];
      const target = index + by;
      if (target < 0 || target >= copy.length) return list;
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });

  return (
    <div className="space-y-3" data-testid="faq-editor">
      {items.map((item, index) => (
        <div key={item.key} className="space-y-2 rounded-lg border p-3" data-faq-row>
          <div className="flex items-center gap-2">
            <input
              name="faq_q"
              dir={dir}
              value={item.q}
              onChange={(event) => update(item.key, { q: event.target.value })}
              placeholder={t('faqQuestion')}
              className="h-9 flex-1 rounded-md border bg-background px-3 text-sm font-medium"
            />
            <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={t('faqUp')} className="rounded-md border p-1.5 disabled:opacity-30">
              <ArrowUp className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => move(index, 1)} disabled={index === items.length - 1} aria-label={t('faqDown')} className="rounded-md border p-1.5 disabled:opacity-30">
              <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setItems((list) => list.filter((row) => row.key !== item.key))}
              aria-label={t('faqRemove')}
              className="rounded-md border p-1.5 text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <textarea
            name="faq_a"
            dir={dir}
            rows={2}
            value={item.a}
            onChange={(event) => update(item.key, { a: event.target.value })}
            placeholder={t('faqAnswer')}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => {
          setItems((list) => [...list, { key: next, q: '', a: '' }]);
          setNext((n) => n + 1);
        }}
        className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted"
      >
        <Plus className="h-4 w-4" />
        {t('faqAdd')}
      </button>
    </div>
  );
}
