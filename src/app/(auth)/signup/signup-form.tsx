'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { signupAction, type FormState } from '../actions';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';

export default function SignupForm({ plan = null }: { plan?: string | null }) {
  const t = useTranslations('auth');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [state, formAction] = useActionState<FormState, FormData>(signupAction, {});

  const errorText = state?.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : state.error.startsWith('common.')
        ? tCommon(state.error.replace('common.', '') as never)
        : t(state.error.replace('auth.', '') as never)
    : null;
  const infoText = state?.info ? t(state.info.replace('auth.', '') as never) : null;

  return (
    <Card>
      <CardContent className="pt-5">
        <form action={formAction} className="space-y-4">
          {/* the plan picked on the pricing section, carried to the shop setup */}
          {plan ? <input type="hidden" name="plan" value={plan} /> : null}
          <div className="field">
            <Label htmlFor="full_name">{t('yourName')}</Label>
            <Input id="full_name" name="full_name" autoComplete="name" required />
          </div>
          <div className="field">
            <Label htmlFor="email">{tCommon('email')}</Label>
            <Input id="email" name="email" type="email" dir="ltr" autoComplete="email" required />
          </div>
          <div className="field">
            <Label htmlFor="password">{t('password')}</Label>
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
          {infoText ? (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{infoText}</p>
          ) : null}

          <SubmitButton className="w-full">{t('signup')}</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
