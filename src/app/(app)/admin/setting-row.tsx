'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { deleteSetting, saveSetting, type AdminState } from './actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/submit-button';

export function SettingRow({
  settingKey,
  label,
  shownValue,
  isSecret,
}: {
  settingKey: string;
  label: string;
  shownValue: string | null;
  isSecret: boolean;
}) {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<AdminState, FormData>(saveSetting, {});

  const errorText = state?.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : t('value')
    : null;

  return (
    <div className="space-y-2 border-b py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-2">
        <code dir="ltr" className="rounded bg-muted px-2 py-0.5 text-xs">
          {settingKey}
        </code>
        <span className="text-sm font-medium">{label}</span>
        {isSecret ? <Badge variant="warning">{t('secret')}</Badge> : null}
        {shownValue ? (
          <code dir="ltr" className="text-xs text-muted-foreground">
            {shownValue}
          </code>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      <form action={formAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="key" value={settingKey} />
        <input type="hidden" name="label" value={label} />
        <input type="hidden" name="is_secret" value={isSecret ? 'true' : 'false'} />
        <Input
          name="value"
          type={isSecret ? 'password' : 'text'}
          dir="ltr"
          placeholder={t('keepValue')}
          className="max-w-md"
          autoComplete="off"
        />
        <SubmitButton size="sm">{tCommon('save')}</SubmitButton>
        <Button
          type="submit"
          size="sm"
          variant="ghost"
          formAction={deleteSetting}
          name="key"
          value={settingKey}
        >
          {tCommon('delete')}
        </Button>
      </form>

      {errorText ? <p className="error-text">{errorText}</p> : null}
      {state?.ok ? <p className="text-xs text-emerald-700">✓</p> : null}
    </div>
  );
}

export function AddSettingForm() {
  const t = useTranslations('admin');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<AdminState, FormData>(saveSetting, {});

  const errorText = state?.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : t('newKeyName')
    : null;

  return (
    <form action={formAction} className="space-y-3 rounded-lg border border-dashed p-3">
      <p className="text-sm font-medium">{t('addKey')}</p>
      <div className="grid gap-2 md:grid-cols-3">
        <Input name="key" dir="ltr" placeholder={t('newKeyName')} required />
        <Input name="label" placeholder={t('label')} />
        <Input name="value" type="password" dir="ltr" placeholder={t('value')} autoComplete="off" />
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" name="is_secret" defaultChecked />
        {t('secret')}
      </label>
      {errorText ? <p className="error-text">{errorText}</p> : null}
      <SubmitButton size="sm">{t('addKey')}</SubmitButton>
    </form>
  );
}
