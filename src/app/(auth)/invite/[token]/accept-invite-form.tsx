'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { acceptInviteAction, type FormState } from '../../actions';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';

export default function AcceptInviteForm({
  token,
  email,
  isAuthenticated,
  currentEmail,
}: {
  token: string;
  email: string;
  isAuthenticated: boolean;
  currentEmail: string | null;
}) {
  const t = useTranslations('invite');
  const tAuth = useTranslations('auth');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<FormState, FormData>(acceptInviteAction, {});

  const emailMismatch = isAuthenticated && currentEmail && currentEmail.toLowerCase() !== email.toLowerCase();

  const errorText = state?.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : state.error.startsWith('common.')
        ? tCommon(state.error.replace('common.', '') as never)
        : tAuth(state.error.replace('auth.', '') as never)
    : null;

  if (emailMismatch) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="error-text">{t('wrongEmail')}</p>
          <p className="mt-2 text-xs text-muted-foreground">{t('signedInAs', { email: currentEmail })}</p>
          <form action="/api/logout" method="post" className="mt-3">
            <input type="hidden" name="next" value={`/invite/${token}`} />
            <button type="submit" className="h-9 w-full rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
              {t('signOutAndAccept')}
            </button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="pt-5">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="token" value={token} />

          {!isAuthenticated ? (
            <>
              <div className="field">
                <Label htmlFor="email">{tCommon('email')}</Label>
                <Input id="email" name="email" type="email" dir="ltr" defaultValue={email} readOnly />
              </div>
              <div className="field">
                <Label htmlFor="password">{t('password')}</Label>
                <Input id="password" name="password" type="password" dir="ltr" minLength={10} required autoComplete="new-password" />
                <p className="hint-text">{tAuth('passwordHint')}</p>
              </div>
            </>
          ) : null}

          <div className="field">
            <Label htmlFor="full_name">{t('fullName')}</Label>
            <Input id="full_name" name="full_name" required />
          </div>

          {errorText ? <p className="error-text">{errorText}</p> : null}
          {state?.info ? (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              {tAuth(state.info.replace('auth.', '') as never)}
            </p>
          ) : null}

          <SubmitButton className="w-full">{t('accept')}</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
