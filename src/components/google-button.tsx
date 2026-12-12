import { getTranslations } from 'next-intl/server';
import { googleConfig } from '@/lib/google-auth';

/**
 * "Continue with Google" above a sign-in, sign-up or invitation form, with an
 * "or" line under it. Shows only when the platform admin has set Google up.
 */
export async function GoogleButton({ next, plan, invite }: { next?: string; plan?: string | null; invite?: string }) {
  if (!(await googleConfig())) return null;
  const t = await getTranslations('auth');
  const params = new URLSearchParams();
  if (next) params.set('next', next);
  if (plan) params.set('plan', plan);
  if (invite) params.set('invite', invite);
  const query = params.toString();
  return (
    <div className="space-y-4">
      <a
        href={`/api/auth/google/start${query ? `?${query}` : ''}`}
        className="flex h-11 w-full items-center justify-center rounded-lg border border-border bg-card text-sm font-semibold hover:bg-muted"
        data-testid="google-sign-in"
      >
        {t('continueWithGoogle')}
      </a>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {t('orWithEmail')}
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
