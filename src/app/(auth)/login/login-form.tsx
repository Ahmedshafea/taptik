'use client';

import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';

/**
 * A plain form post to /api/login: no client state, so it works the moment the
 * page paints and the server can answer with the session cookie and a redirect.
 */
export default function LoginForm({
  error,
  next,
  wait = 15,
  portal,
}: {
  error?: string | null;
  next?: string;
  wait?: number;
  portal?: 'admin';
}) {
  const t = useTranslations('auth');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');

  const errorText =
    error === 'credentials'
      ? t('invalidCredentials')
      : error === 'disabled'
        ? tErrors('account_disabled')
        : error === 'locked'
          ? t('lockedWait', { n: wait })
          : error === 'expired'
            ? t('twoStepExpired')
            : error === 'use_console'
              ? t('useConsole')
            : error?.startsWith('google_')
              ? t(`googleError.${error.slice(7)}` as never)
              : null;

  return (
    <Card>
      <CardContent className="pt-5">
        <form action="/api/login" method="post" className="space-y-4">
          {next ? <input type="hidden" name="next" value={next} /> : null}
          {portal ? <input type="hidden" name="portal" value={portal} /> : null}
          <div className="field">
            <Label htmlFor="email">{tCommon('email')}</Label>
            <Input id="email" name="email" type="email" dir="ltr" autoComplete="email" required />
          </div>
          <div className="field">
            <Label htmlFor="password">{t('password')}</Label>
            <Input id="password" name="password" type="password" dir="ltr" autoComplete="current-password" required />
          </div>

          {errorText ? <p className="error-text">{errorText}</p> : null}

          <SubmitButton className="w-full">{t('login')}</SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
