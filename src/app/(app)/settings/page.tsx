import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SettingsTabs } from './tabs';
import { MerchantDetailsForm } from './own-forms';
import { getAppSettings } from '@/lib/repo';

export const dynamic = 'force-dynamic';

/**
 * The shop's own settings: its details and the dashboard's colours. What guests
 * see is under Menu, and how orders work is under Orders.
 */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('settings');
  const tM = await getTranslations('menuSettings');
  const locale = await getLocale();
  const saved = (await searchParams).saved === '1';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{tM('saved')}</span> : null}
      </div>

      <SettingsTabs />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('merchant')}</CardTitle>
        </CardHeader>
        <CardContent>
          <MerchantDetailsForm merchant={merchant} locale={locale} nameEn={(await getAppSettings(merchant.id)).menu.nameEn} />
        </CardContent>
      </Card>

    </div>
  );
}
