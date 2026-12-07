'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';
import { resetPasswordAction, type ResetState } from '../../actions';

const EMPTY: ResetState = {};

export default function ResetForm({ token }: { token: string }) {
  const t = useTranslations('auth');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<ResetState, FormData>(resetPasswordAction, EMPTY);

  const errorText = state.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : t(state.error.replace('auth.', '') as never)
    : null;

  return (
    <Card>
      <CardContent className="pt-5">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="token" value={token} />
          <div className="field">
            <Label htmlFor="password">{t('newPassword')}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              minLength={10}
              required
            />
            <p className="hint-text">{t('passwordHint')}</p>
          </div>

          {errorText ? <p className="error-text">{errorText}</p> : null}

          <SubmitButton className="w-full">{t('resetSave')}</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
