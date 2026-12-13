import { weekdayName } from '@/lib/hours';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { getAppSettings, listMenu } from '@/lib/repo';
import { saveMenuSettingsAction } from '../../settings/store-actions';
import { MenuTabs } from '../tabs';

export const dynamic = 'force-dynamic';

/** What the guests' menu says besides the items: welcome, hours, prep time, the offer, how prices show. */
export default async function MenuDetailsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('menuSettings');
  const locale = await getLocale();
  const saved = (await searchParams).saved === '1';
  const { menu } = await getAppSettings(merchant.id);
  const sections = await listMenu(merchant.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('detailsTitle')}</h1>
          <p className="page-subtitle">{t('detailsSubtitle')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>
      <MenuTabs isOwner />

      <form action={saveMenuSettingsAction} className="rounded-xl border bg-card p-4" data-testid="menu-details-form">
        <h2 className="text-base font-semibold">{t('details')}</h2>
        <p className="hint-text mt-1">{t('detailsHint')}</p>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <label className="field md:col-span-2">
            <span className="text-sm font-medium">{t('welcome')}</span>
            <input name="welcome" defaultValue={menu.welcome} maxLength={200} className="input" placeholder={t('welcomePlaceholder')} />
          </label>
          <div className="grid gap-3 rounded-lg border p-3 md:col-span-2 md:grid-cols-2">
            <p className="text-sm font-semibold md:col-span-2">{t('infoTitle')}</p>
            <label className="field">
              <span className="text-sm font-medium">{t('prepRange')}</span>
              <span className="flex items-center gap-2" dir="ltr">
                <input name="prepMin" type="number" min={0} max={180} defaultValue={menu.prepMin || ''} placeholder="15" className="input w-20" />
                <span className="text-muted-foreground">-</span>
                <input name="prepMax" type="number" min={0} max={180} defaultValue={menu.prepMax || ''} placeholder="20" className="input w-20" />
                <span className="text-xs text-muted-foreground">{t('minutes')}</span>
              </span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('hours')}</span>
              <span className="flex items-center gap-2" dir="ltr">
                <input name="opensAt" type="time" defaultValue={menu.opensAt} className="input" />
                <span className="text-muted-foreground">-</span>
                <input name="closesAt" type="time" defaultValue={menu.closesAt} className="input" />
              </span>
              <span className="hint-text">{t('hoursHint')}</span>
            </label>
            <details className="rounded-lg border p-3 md:col-span-2" open={Boolean(menu.weekHours)} data-testid="week-hours">
              <summary className="cursor-pointer text-sm font-semibold">{t('weekHoursTitle')}</summary>
              <label className="mt-2 flex items-start gap-2 text-sm">
                <input type="checkbox" name="weekHoursOn" defaultChecked={Boolean(menu.weekHours)} className="mt-1" data-testid="week-hours-on" />
                <span>
                  {t('weekHoursOn')}
                  <span className="block text-xs text-muted-foreground">{t('weekHoursHint')}</span>
                </span>
              </label>
              <div className="mt-2 space-y-1.5">
                {[6, 0, 1, 2, 3, 4, 5].map((day) => {
                  const entry = menu.weekHours?.[day] ?? { closed: false, opensAt: menu.opensAt, closesAt: menu.closesAt };
                  return (
                    <div key={day} className="flex flex-wrap items-center gap-2 text-sm" data-testid="week-day">
                      <span className="w-16 font-medium">{weekdayName(day, locale)}</span>
                      <span className="flex items-center gap-1" dir="ltr">
                        <input name={`wh_open_${day}`} type="time" defaultValue={entry.opensAt} className="input h-8 w-28 text-xs" />
                        <span className="text-muted-foreground">-</span>
                        <input name={`wh_close_${day}`} type="time" defaultValue={entry.closesAt} className="input h-8 w-28 text-xs" />
                      </span>
                      <label className="flex items-center gap-1 text-xs text-muted-foreground">
                        <input type="checkbox" name={`wh_closed_${day}`} defaultChecked={entry.closed} />
                        {t('dayClosed')}
                      </label>
                    </div>
                  );
                })}
              </div>
            </details>
          </div>
          <div className="grid gap-3 rounded-lg border p-3 md:col-span-2 md:grid-cols-2" data-testid="socials">
            <p className="text-sm font-semibold md:col-span-2">{t('socialsTitle')}</p>
            <p className="hint-text md:col-span-2">{t('socialsHint')}</p>
            {(['instagram', 'facebook', 'tiktok', 'whatsapp'] as const).map((key) => (
              <label key={key} className="field">
                <span className="text-sm font-medium">{t(`social.${key}`)}</span>
                <input
                  name={`social_${key}`}
                  defaultValue={menu.socials[key]}
                  maxLength={200}
                  dir="ltr"
                  placeholder={key === 'whatsapp' ? '01xxxxxxxxx' : t('socialPh')}
                  className="input"
                />
              </label>
            ))}
          </div>

          <div className="grid gap-3 rounded-lg border p-3 md:col-span-2 md:grid-cols-2">
            <p className="text-sm font-semibold md:col-span-2">{t('promoTitleLabel')}</p>
            <label className="field">
              <span className="text-sm font-medium">{t('promoTitle')}</span>
              <input name="promoTitle" maxLength={60} defaultValue={menu.promoTitle} placeholder={t('promoTitlePlaceholder')} className="input" />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('promoSection')}</span>
              <select name="promoSectionId" defaultValue={menu.promoSectionId} className="input">
                <option value="">{t('promoNoSection')}</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>{section.name_ar}</option>
                ))}
              </select>
            </label>
            <label className="field md:col-span-2">
              <span className="text-sm font-medium">{t('promoText')}</span>
              <input name="promoText" maxLength={160} defaultValue={menu.promoText} placeholder={t('promoTextPlaceholder')} className="input" />
              <span className="hint-text">{t('promoHint')}</span>
            </label>
          </div>

          <label className="field">
            <span className="text-sm font-medium">{t('currency')}</span>
            <select name="currencyDisplay" defaultValue={menu.currencyDisplay} className="input">
              <option value="symbol">{t('currencySymbol', { example: formatMoney(84, merchant.currency, 'ar') })}</option>
              <option value="code">{t('currencyCode', { example: formatMoney(84, merchant.currency, 'en') })}</option>
            </select>
          </label>
          <div className="space-y-2">
            {([
              ['showCalories', menu.showCalories],
              ['showPrepTime', menu.showPrepTime],
            ] as const).map(([key, value]) => (
              <label key={key} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                <span>{t(key)}</span>
                <input type="checkbox" name={key} defaultChecked={value} className="h-4 w-4 accent-[hsl(var(--primary))]" />
              </label>
            ))}
          </div>

        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('save')}</button>
        </div>
      </form>
    </div>
  );
}
