'use client';

import { useActionState, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { changePasswordAction, type PasswordState } from './actions';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';

export function PasswordForm() {
  const t = useTranslations('password');
  const tAuth = useTranslations('auth');
  const [state, formAction] = useActionState<PasswordState, FormData>(changePasswordAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  const error = state.error
    ? state.error.startsWith('auth.')
      ? tAuth(state.error.replace('auth.', '') as never)
      : t(state.error.replace('password.', '') as never)
    : null;

  return (
    <form ref={formRef} action={formAction} className="space-y-3 rounded-xl border bg-background p-4">
      <div>
        <h2 className="text-base font-semibold">{t('title')}</h2>
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="field">
          <Label htmlFor="pw-current">{t('current')}</Label>
          <Input id="pw-current" name="current" type="password" autoComplete="current-password" required dir="ltr" />
        </div>
        <div className="field">
          <Label htmlFor="pw-new">{t('new')}</Label>
          <Input id="pw-new" name="password" type="password" autoComplete="new-password" required minLength={10} dir="ltr" />
        </div>
        <div className="field">
          <Label htmlFor="pw-confirm">{t('confirm')}</Label>
          <Input id="pw-confirm" name="confirm" type="password" autoComplete="new-password" required minLength={10} dir="ltr" />
        </div>
      </div>
      <p className="hint-text">{tAuth('passwordHint')}</p>
      {error ? <p className="error-text">{error}</p> : null}
      {state.ok ? <p className="text-sm text-emerald-700">{t('done')}</p> : null}
      <SubmitButton>{t('save')}</SubmitButton>
    </form>
  );
}
