'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';
import { requestResetAction, type ResetRequestState } from '../actions';

const EMPTY: ResetRequestState = {};

export default function ForgotForm() {
  const t = useTranslations('auth');
  const tCommon = useTranslations('common');
  const [state, formAction] = useActionState<ResetRequestState, FormData>(requestResetAction, EMPTY);

  return (
    <Card>
      <CardContent className="pt-5">
        <form action={formAction} className="space-y-4">
          <div className="field">
            <Label htmlFor="email">{tCommon('email')}</Label>
            <Input id="email" name="email" type="email" dir="ltr" autoComplete="email" required />
          </div>

          {state.ok ? (
            <div className="space-y-1 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <p>{t('resetSent')}</p>
              {state.link ? (
                <>
                  <p className="text-xs">{t('localResetHint')}</p>
                  <a href={state.link} className="block break-all text-xs underline" dir="ltr">
                    {state.link}
                  </a>
                </>
              ) : null}
            </div>
          ) : null}

          <SubmitButton className="w-full">{t('sendReset')}</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
