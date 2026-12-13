import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { getAppSettings } from '@/lib/repo';
import { clock12 } from '@/lib/hours';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SubmitButton } from '@/components/submit-button';
import { SettingsTabs } from '../tabs';
import { saveEmailSettingsAction } from '../actions';

export const dynamic = 'force-dynamic';

/** Which emails the owner gets: the daily digest can be turned off or moved to another hour. */
export default async function EmailSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('settings');
  const tM = await getTranslations('menuSettings');
  const tCommon = await getTranslations('common');
  const locale = await getLocale();
  const saved = (await searchParams).saved === '1';
  const { email } = await getAppSettings(merchant.id);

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
          <CardTitle className="text-base">{t('emailsTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={saveEmailSettingsAction} className="space-y-4" data-testid="email-settings">
            <div className="grid items-start gap-4 md:grid-cols-2">
              <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
                <input type="checkbox" name="digest_enabled" data-testid="digest-enabled" defaultChecked={email.digestEnabled} className="mt-1" />
                <span>
                  <span className="font-semibold">{t('digestEmail')}</span>
                  <span className="block text-xs text-muted-foreground">{t('digestEmailHint')}</span>
                </span>
              </label>
              <label className="field">
                <span className="text-sm font-medium">{t('digestHour')}</span>
                <select name="digest_hour" data-testid="digest-hour" defaultValue={email.digestHour} className="input">
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option key={hour} value={hour}>
                      {clock12(`${String(hour).padStart(2, '0')}:00`, locale)}
                    </option>
                  ))}
                </select>
                <span className="hint-text">{t('digestHourHint')}</span>
              </label>
            </div>
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{t('emailsAlways')}</p>
            <SubmitButton>{tCommon('save')}</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
