'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronUp, Pencil, Plus, Settings2, Trash2 } from 'lucide-react';
import { ConfirmSubmit } from '@/components/confirm-submit';
import { ActionMenu, ActionMenuItem } from '@/components/ui/action-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { MenuSectionWithItems } from '@/lib/types';
import {
  addSectionAction,
  deleteSectionAction,
  moveSectionAction,
  renameSectionAction,
  type MenuState,
} from './actions';

const EMPTY: MenuState = {};

const ICON_KEYS = [
  'coffee',
  'cold',
  'tea',
  'food',
  'sandwich',
  'dessert',
  'salad',
  'grill',
  'pizza',
  'breakfast',
  'other',
] as const;

function IconSelect({ defaultValue, id }: { defaultValue?: string | null; id: string }) {
  const t = useTranslations('menu');
  const labels = t.raw('icons') as Record<string, string>;
  return (
    <div className="field">
      <Label htmlFor={id}>{t('sectionIcon')}</Label>
      <select
        id={id}
        name="icon"
        defaultValue={defaultValue ?? 'other'}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
      >
        {ICON_KEYS.map((key) => (
          <option key={key} value={key}>
            {labels[key] ?? key}
          </option>
        ))}
      </select>
    </div>
  );
}

function Feedback({ state }: { state: MenuState }) {
  const t = useTranslations('menu');
  const tErrors = useTranslations('errors');
  if (!state.error && !state.ok) return null;
  const text = state.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : t(state.error.replace('menu.', '') as never)
    : t('saved');
  return <p className={state.error ? 'error-text' : 'text-xs text-primary'}>{text}</p>;
}

function SectionRow({ section }: { section: MenuSectionWithItems }) {
  const t = useTranslations('menu');
  const tCommon = useTranslations('common');
  const [renaming, setRenaming] = useState(false);
  const [state, formAction, pending] = useActionState(renameSectionAction, EMPTY);

  useEffect(() => {
    if (state.ok) setRenaming(false);
  }, [state.ok]);

  return (
    <li className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            {section.name_ar}
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {t('itemsCount', { n: section.items.length })}
            </span>
          </p>
          {section.name_en ? (
            <p className="truncate text-[11px] text-muted-foreground" dir="ltr">
              {section.name_en}
            </p>
          ) : null}
        </div>

        <ActionMenu label={tCommon('actions')}>
          <ActionMenuItem>
            <Link href={`/menu/items?section=${section.id}`}>
              <Settings2 className="h-3.5 w-3.5" />
              {t('manageItems')}
            </Link>
          </ActionMenuItem>
          <ActionMenuItem>
            <button type="button" onClick={() => setRenaming((value) => !value)}>
              <Pencil className="h-3.5 w-3.5" />
              {tCommon('edit')}
            </button>
          </ActionMenuItem>
          <ActionMenuItem>
            <form action={moveSectionAction}>
              <input type="hidden" name="id" value={section.id} />
              <input type="hidden" name="direction" value="up" />
              <button type="submit">
                <ChevronUp className="h-3.5 w-3.5" />
                {t('moveUp')}
              </button>
            </form>
          </ActionMenuItem>
          <ActionMenuItem>
            <form action={moveSectionAction}>
              <input type="hidden" name="id" value={section.id} />
              <input type="hidden" name="direction" value="down" />
              <button type="submit">
                <ChevronDown className="h-3.5 w-3.5" />
                {t('moveDown')}
              </button>
            </form>
          </ActionMenuItem>
          <ActionMenuItem className="text-destructive">
            <form action={deleteSectionAction}>
              <input type="hidden" name="id" value={section.id} />
              <ConfirmSubmit message={t('deleteSectionConfirmCount', { n: section.items.length })} className="text-destructive">
                <Trash2 className="h-3.5 w-3.5" />
                {tCommon('delete')}
              </ConfirmSubmit>
            </form>
          </ActionMenuItem>
        </ActionMenu>
      </div>

      {renaming ? (
        <form action={formAction} className="space-y-2 border-t border-border/60 bg-muted/20 px-3 py-3">
          <input type="hidden" name="id" value={section.id} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Input name="name_ar" defaultValue={section.name_ar} required aria-label={t('sectionNameAr')} />
            <Input name="name_en" dir="ltr" defaultValue={section.name_en ?? ''} aria-label={t('sectionNameEn')} />
          </div>
          <IconSelect defaultValue={section.icon} id={`icon-${section.id}`} />
          <Feedback state={state} />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
            >
              {tCommon('save')}
            </button>
            <button type="button" onClick={() => setRenaming(false)} className="rounded-lg border px-3 py-1.5 text-xs">
              {tCommon('cancel')}
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

export function AddSectionForm() {
  const t = useTranslations('menu');
  const tCommon = useTranslations('common');
  const [state, formAction, pending] = useActionState(addSectionAction, EMPTY);

  return (
    <details className="rounded-2xl border border-dashed border-border bg-card">
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold">{t('addSection')}</summary>
      <form action={formAction} className="space-y-3 border-t border-border/60 p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="field">
          <Label htmlFor="new_section_ar">{t('sectionNameAr')}</Label>
          <Input id="new_section_ar" name="name_ar" placeholder={t('placeholderSectionAr')} required />
        </div>
        <div className="field">
          <Label htmlFor="new_section_en">{t('sectionNameEn')}</Label>
          <Input id="new_section_en" name="name_en" dir="ltr" placeholder={t('placeholderSectionEn')} />
        </div>
        <IconSelect id="new_section_icon" />
      </div>
      <Feedback state={state} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        <Plus className="h-4 w-4" />
        {t('addSection')}
      </button>
      </form>
    </details>
  );
}

export function MenuEditor({ sections }: { sections: MenuSectionWithItems[] }) {
  const t = useTranslations('menu');

  if (sections.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted-foreground">{t('noSections')}</p>
    );
  }

  return (
    <ul className="space-y-2">
      {sections.map((section) => (
        <SectionRow key={section.id} section={section} />
      ))}
    </ul>
  );
}
