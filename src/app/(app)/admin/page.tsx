import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { maskSecret } from '@/lib/format';
import { listPlatformSettings } from '@/lib/repo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { WalletPanel } from './wallet-panel';
import { AddSettingForm, SettingRow } from './setting-row';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  await requirePlatformAdmin();
  const t = await getTranslations('admin');

  const settings = await listPlatformSettings();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
        {t('envNote')}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('keys')}</CardTitle>
        </CardHeader>
        <CardContent>
          {settings.length === 0 ? (
            <p className="pb-2 text-sm text-muted-foreground">{t('noSettings')}</p>
          ) : (
            settings.map((setting) => (
              <SettingRow
                key={setting.key}
                settingKey={setting.key}
                label={setting.label ?? setting.key}
                shownValue={Number(setting.is_secret) === 1 ? maskSecret(setting.value) : setting.value}
                isSecret={Number(setting.is_secret) === 1}
              />
            ))
          )}
          <p className="hint-text py-2">{t('maskedNote')}</p>
        </CardContent>
      </Card>

      <WalletPanel />

      <AddSettingForm />
    </div>
  );
}
