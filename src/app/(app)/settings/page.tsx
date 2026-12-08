import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { brandColorFor } from '@/lib/brand';
import { SettingsForm } from './settings-form';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('settings');
  const locale = await getLocale();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/settings/menu" className="rounded-xl border bg-card p-4 transition hover:border-primary/50">
          <p className="text-sm font-semibold">{t('menuSettingsLink')}</p>
          <p className="hint-text mt-1">{t('menuSettingsHint')}</p>
        </Link>
        <Link href="/settings/cashier" className="rounded-xl border bg-card p-4 transition hover:border-primary/50">
          <p className="text-sm font-semibold">{t('cashierSettingsLink')}</p>
          <p className="hint-text mt-1">{t('cashierSettingsHint')}</p>
        </Link>
        <Link href="/billing" className="rounded-xl border bg-card p-4 transition hover:border-primary/50">
          <p className="text-sm font-semibold">{t('billingLink')}</p>
          <p className="hint-text mt-1">{t('billingLinkHint')}</p>
        </Link>
      </div>

      <SettingsForm merchant={merchant} locale={locale} effectiveColor={await brandColorFor(merchant)} />
    </div>
  );
}
