import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getLoginChallenge } from '@/lib/repo';

export const dynamic = 'force-dynamic';

/** Second sign-in step for accounts with two-step sign-in switched on. */
export default async function LoginVerifyPage({ searchParams }: { searchParams: Promise<{ c?: string; error?: string }> }) {
  const t = await getTranslations('auth');
  const { c = '', error } = await searchParams;
  if (!(await getLoginChallenge(c))) redirect('/login?error=expired');

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('twoStepTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('twoStepSubtitle')}</p>
      </div>
      {error ? <p className="error-text" data-testid="two-step-error">{error === 'slow' ? t('twoStepSlow') : t('twoStepWrong')}</p> : null}
      <form action="/api/login/verify" method="post" className="space-y-3">
        <input type="hidden" name="c" value={c} />
        <input
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          dir="ltr"
          placeholder="123456"
          className="h-12 w-full rounded-md border bg-background px-3 text-center text-2xl tracking-[0.4em]"
        />
        <button type="submit" className="h-10 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground">{t('twoStepSubmit')}</button>
      </form>
      <p className="text-center text-xs text-muted-foreground">{t('twoStepRecovery')}</p>
      <p className="text-center text-sm">
        <Link href="/login" className="text-primary hover:underline">{t('twoStepBack')}</Link>
      </p>
    </div>
  );
}
