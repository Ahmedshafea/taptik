import Link from 'next/link';
import { Lock } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { Feature } from '@/lib/billing/entitlements';

/**
 * Shown in place of a screen the shop's plan does not include: what the
 * screen does, which plan has it, and the way to the plans page.
 */
export async function PlanLocked({ feature, reason = 'plan_feature' }: { feature: Feature; reason?: string | null }) {
  const t = await getTranslations('planLock');
  const key = feature === 'loyalty' || feature === 'wallet_messages' ? 'loyalty' : 'orders';
  return (
    <div data-testid="plan-locked" data-feature={feature} className="mx-auto max-w-lg rounded-xl border bg-card p-6 text-center">
      <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted">
        <Lock className="h-5 w-5 text-muted-foreground" aria-hidden />
      </span>
      <h1 className="text-lg font-semibold">
        {reason === 'subscription_blocked' ? t('blockedTitle') : reason === 'subscription_pending' ? t('pendingTitle') : t(`${key}.title`)}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {reason === 'subscription_blocked' ? t('blockedText') : reason === 'subscription_pending' ? t('pendingText') : t(`${key}.text`)}
      </p>
      <Link href="/billing" className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
        {t('cta')}
      </Link>
    </div>
  );
}
