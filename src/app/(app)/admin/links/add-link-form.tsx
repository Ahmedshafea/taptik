'use client';

import { useActionState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { saveLink, type AdminState } from '../actions';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';

const selectClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function AddLinkForm() {
  const t = useTranslations('admin');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<AdminState, FormData>(saveLink, {});

  const errorText = state?.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : state.error === 'admin.linkUrl'
        ? t('linkUrl')
        : t('linkLabel')
    : null;

  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-dashed p-3">
      <p className="text-sm font-medium">{t('addLink')}</p>
      <div className="grid gap-2 md:grid-cols-3">
        <Input name="label" placeholder={t('linkLabel')} required />
        <Input name="url" dir="ltr" placeholder="https://" required />
        <select name="kind" className={selectClass} defaultValue="hosting">
          <option value="hosting">{t('kinds.hosting')}</option>
          <option value="domain">{t('kinds.domain')}</option>
          <option value="docs">{t('kinds.docs')}</option>
          <option value="other">{t('kinds.other')}</option>
        </select>
      </div>
      {errorText ? <p className="error-text">{errorText}</p> : null}
      {state?.ok ? <p className="text-xs text-emerald-700">✓</p> : null}
      <SubmitButton size="sm">{t('addLink')}</SubmitButton>
    </form>
  );
}
