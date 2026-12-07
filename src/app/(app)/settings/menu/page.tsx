import { getLocale, getTranslations } from 'next-intl/server';
import { Check } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { getAppSettings, getMerchantTheme, listBranchTables, listBranches, listMenu } from '@/lib/repo';
import { THEMES, themeById } from '@/lib/themes';
import { saveMenuSettingsAction, saveMenuSlugAction, saveTablesAction, setThemeAction } from '../store-actions';
import { isLegacySlug } from '@/lib/slug';

export const dynamic = 'force-dynamic';

export default async function MenuSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; slugError?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('menuSettings');
  const locale = await getLocale();
  const query = await searchParams;
  const saved = query.saved === '1';
  const slugError = query.slugError === 'taken' ? 'taken' : query.slugError === 'invalid' ? 'invalid' : null;
  const themeId = await getMerchantTheme(merchant.id);
  const active = themeById(themeId);
  const { menu } = await getAppSettings(merchant.id);
  const branches = await listBranches(merchant.id);
  const sections = await listMenu(merchant.id);
  const branchTables = await Promise.all(
    branches.map(async (branch) => ({ branch, tables: await listBranchTables(merchant.id, branch.id) }))
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>

      <section className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{t('themes')}</h2>
          <p className="hint-text">{t('themesHint')}</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {THEMES.map((theme) => {
            const isActive = theme.id === active.id;
            return (
              <form key={theme.id} action={setThemeAction}>
                <input type="hidden" name="theme" value={theme.id} />
                <button
                  type="submit"
                  aria-pressed={isActive}
                  data-theme-card={theme.id}
                  className={`w-full overflow-hidden rounded-xl border text-start transition ${
                    isActive ? 'border-primary ring-2 ring-primary/40' : 'hover:border-primary/50'
                  }`}
                >
                  <span className="block" style={{ backgroundColor: theme.menu.bg }}>
                    <span className="flex items-center justify-between px-2.5 pt-2">
                      <span className="h-2 w-10 rounded-full" style={{ backgroundColor: theme.menu.fg }} />
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: theme.menu.primary }} />
                    </span>
                    <span className="mt-2 block px-2.5">
                      <span className="block rounded-md px-2 py-1.5" style={{ backgroundColor: theme.menu.card }}>
                        <span className="block h-1.5 w-12 rounded-full" style={{ backgroundColor: theme.menu.fg, opacity: 0.85 }} />
                        <span className="mt-1 block h-1 w-8 rounded-full" style={{ backgroundColor: theme.menu.primary }} />
                      </span>
                    </span>
                    <span className="mt-2 flex gap-1 px-2.5 pb-2">
                      <span className="h-2 flex-1 rounded-sm" style={{ backgroundColor: theme.menu.muted, opacity: 0.6 }} />
                      <span className="h-2 w-6 rounded-sm" style={{ backgroundColor: theme.menu.primary }} />
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2 bg-card px-2.5 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">{locale === 'en' ? theme.nameEn : theme.nameAr}</span>
                      <span className="mt-1 flex gap-1">
                        {[theme.app.bg, theme.app.card, theme.app.primary, theme.app.fg].map((color) => (
                          <span key={color} className="h-2.5 w-2.5 rounded-full border" style={{ backgroundColor: color }} />
                        ))}
                      </span>
                    </span>
                    {isActive ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
                  </span>
                </button>
              </form>
            );
          })}
        </div>
      </section>

      <section id="menu-link" className="rounded-xl border bg-card p-4">
        <h2 className="text-base font-semibold">{t('menuLink')}</h2>
        <p className="hint-text mt-1">{t('menuLinkHint')}</p>
        {slugError ? <p className="error-text mt-2">{t(slugError === 'taken' ? 'slugTaken' : 'slugInvalid')}</p> : null}
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {branches.map((branch) => (
            <form key={branch.id} action={saveMenuSlugAction} className="rounded-lg border p-3">
              <input type="hidden" name="branchId" value={branch.id} />
              <p className="text-sm font-medium">{branch.name}</p>
              {isLegacySlug(branch.menu_slug) ? <p className="mt-1 text-xs text-amber-700">{t('menuLinkArabic')}</p> : null}
              <div className="mt-2 flex items-stretch overflow-hidden rounded-md border" dir="ltr">
                <span className="flex items-center bg-muted px-2 text-xs text-muted-foreground">/m/</span>
                <input
                  name="slug"
                  required
                  minLength={3}
                  maxLength={40}
                  pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]"
                  defaultValue={isLegacySlug(branch.menu_slug) ? '' : branch.menu_slug ?? ''}
                  placeholder="saber-cafe"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="h-9 min-w-0 flex-1 bg-background px-2 text-sm outline-none"
                />
              </div>
              <div className="mt-2 flex justify-end">
                <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{t('save')}</button>
              </div>
            </form>
          ))}
        </div>
      </section>

      <section id="tables" className="rounded-xl border bg-card p-4">
        <h2 className="text-base font-semibold">{t('tables')}</h2>
        <p className="hint-text mt-1">{t('tablesHint')}</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {branchTables.map(({ branch, tables }) => (
            <form key={branch.id} action={saveTablesAction} className="rounded-lg border p-3">
              <input type="hidden" name="branchId" value={branch.id} />
              <p className="text-sm font-medium">{branch.name}</p>
              <textarea
                name="tables"
                rows={3}
                defaultValue={tables.map((table) => table.label).join('، ')}
                placeholder={t('tablesPlaceholder')}
                className="input mt-2 w-full"
              />
              <div className="mt-2 flex justify-end">
                <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{t('save')}</button>
              </div>
            </form>
          ))}
        </div>
      </section>

      <form action={saveMenuSettingsAction} className="rounded-xl border bg-card p-4">
        <h2 className="text-base font-semibold">{t('details')}</h2>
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
            <span className="text-sm font-medium">{t('deliveryFee')}</span>
            <input name="deliveryFee" type="number" min={0} step="0.5" defaultValue={menu.deliveryFee} className="input" dir="ltr" />
            <span className="hint-text">{t('deliveryFeeHint')}</span>
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('currency')}</span>
            <select name="currencyDisplay" defaultValue={menu.currencyDisplay} className="input">
              <option value="symbol">{t('currencySymbol')}</option>
              <option value="code">{t('currencyCode')}</option>
            </select>
          </label>
          <div className="space-y-2">
            {([
              ['showCalories', menu.showCalories],
              ['showPrepTime', menu.showPrepTime],
              ['ordersEnabled', menu.ordersEnabled],
              ['waiterCall', menu.waiterCall],
              ['deliveryEnabled', menu.deliveryEnabled],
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
