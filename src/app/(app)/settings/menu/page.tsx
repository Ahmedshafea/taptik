import { getLocale, getTranslations } from 'next-intl/server';
import { Check } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { hasFeature } from '@/lib/billing/entitlements';
import { getAppSettings, getMerchantTheme, listBranchTables, listBranches, listMenu } from '@/lib/repo';
import { THEMES, themeById } from '@/lib/themes';
import { ImageFileInput } from '@/components/image-file-input';
import { saveCoverAction, saveBookingSettingsAction, saveMenuSettingsAction, saveMenuSlugAction, saveTablesAction, setMenuTemplateAction, setThemeAction } from '../store-actions';
import { MENU_TEMPLATES } from '@/lib/menu-templates';
import { isLegacySlug } from '@/lib/slug';

export const dynamic = 'force-dynamic';

export default async function MenuSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; slugError?: string; coverError?: string; tablesError?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('menuSettings');
  const locale = await getLocale();
  const query = await searchParams;
  const saved = query.saved === '1';
  const coverError = query.coverError === 'type' ? 'coverType' : query.coverError === 'size' ? 'coverSize' : null;
  const slugError = query.slugError === 'taken' ? 'taken' : query.slugError === 'invalid' ? 'invalid' : null;
  const themeId = await getMerchantTheme(merchant.id);
  const active = themeById(themeId);
  const { menu, bookings } = await getAppSettings(merchant.id);
  const canOrder = await hasFeature(merchant.id, 'orders');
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
      {query.tablesError === 'limit' ? <p className="error-text">{(await getTranslations('errors'))('plan_table_limit')}</p> : null}

      <section id="templates" className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{t('templates')}</h2>
          <p className="hint-text">{t('templatesHint')}</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {MENU_TEMPLATES.map((entry) => {
            const current = entry.id === menu.template;
            const previewSlug = branches.find((branch) => branch.menu_slug)?.menu_slug;
            return (
              <div
                key={entry.id}
                className={`flex flex-col overflow-hidden rounded-xl border bg-background transition ${current ? 'border-primary ring-2 ring-primary/30' : 'hover:border-primary/40'}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/menu-templates/${entry.id}.jpg`} alt="" loading="lazy" className="aspect-[3/4] w-full border-b object-cover object-top" />
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-semibold">
                      {locale === 'en' ? entry.nameEn : entry.nameAr}
                      {current ? <Check className="h-4 w-4 text-primary" /> : null}
                    </p>
                    <p className="hint-text">{locale === 'en' ? entry.forEn : entry.forAr}</p>
                  </div>
                  <div className="mt-auto flex gap-2">
                    <form action={setMenuTemplateAction} className="flex-1">
                      <input type="hidden" name="template" value={entry.id} />
                      <button
                        type="submit"
                        disabled={current}
                        className="w-full rounded-lg bg-primary px-2 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        {current ? t('templateInUse') : t('templateUse')}
                      </button>
                    </form>
                    {previewSlug ? (
                      <a
                        href={`/m/${encodeURIComponent(previewSlug)}?preview=${entry.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border px-2 py-1.5 text-xs font-semibold hover:bg-muted"
                      >
                        {t('templatePreview')}
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section id="cover" className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{t('cover')}</h2>
          <p className="hint-text">{t('coverHint')}</p>
        </div>
        {coverError ? <p className="error-text mt-2">{t(coverError)}</p> : null}
        <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,22rem)_1fr] md:items-center">
          <div className="grid aspect-[16/6] place-items-center overflow-hidden rounded-lg border bg-muted text-xs text-muted-foreground">
            {menu.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={menu.coverUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              t('coverEmpty')
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form action={saveCoverAction} className="flex flex-wrap items-center gap-2">
              <ImageFileInput name="cover" maxBytes={4_000_000} tooLarge={t('coverSize')} className="max-w-full text-xs file:me-2 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-xs" />
              <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{t('coverUpload')}</button>
            </form>
            {menu.coverUrl ? (
              <form action={saveCoverAction}>
                <input type="hidden" name="remove" value="1" />
                <button type="submit" className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/10">{t('coverRemove')}</button>
              </form>
            ) : null}
          </div>
        </div>
      </section>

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

      <section id="bookings" className="rounded-xl border bg-card p-4" data-testid="booking-settings">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{t('bookingsTitle')}</h2>
          <p className="hint-text">{t('bookingsHint')}</p>
        </div>
        {canOrder ? (
          <form action={saveBookingSettingsAction} className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm md:col-span-2">
              <span>{t('bookingEnabled')}</span>
              <input
                type="checkbox"
                name="bookingEnabled"
                defaultChecked={bookings.enabled}
                className="h-4 w-4 accent-[hsl(var(--primary))]"
              />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingSlot')}</span>
              <input name="slotMinutes" type="number" min={10} max={120} step={5} defaultValue={bookings.slotMinutes} className="input" dir="ltr" />
              <span className="hint-text">{t('bookingSlotHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingTurn')}</span>
              <input name="turnMinutes" type="number" min={15} max={240} step={15} defaultValue={bookings.turnMinutes} className="input" dir="ltr" />
              <span className="hint-text">{t('bookingTurnHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingCapacity')}</span>
              <input name="capacity" type="number" min={1} max={2000} step={1} defaultValue={bookings.capacity} className="input" dir="ltr" />
              <span className="hint-text">{t('bookingCapacityHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingPartyMax')}</span>
              <input name="partyMax" type="number" min={1} max={50} step={1} defaultValue={bookings.partyMax} className="input" dir="ltr" />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingDaysAhead')}</span>
              <input name="daysAhead" type="number" min={0} max={60} step={1} defaultValue={bookings.daysAhead} className="input" dir="ltr" />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingLead')}</span>
              <input name="leadMinutes" type="number" min={0} max={240} step={15} defaultValue={bookings.leadMinutes} className="input" dir="ltr" />
            </label>
            <label className="field md:col-span-2">
              <span className="text-sm font-medium">{t('bookingConfirm')}</span>
              <select name="confirmMode" defaultValue={bookings.confirmMode} className="input">
                <option value="auto">{t('bookingConfirmAuto')}</option>
                <option value="manual">{t('bookingConfirmManual')}</option>
              </select>
            </label>
            <p className="hint-text md:col-span-2">{t('bookingLinkHint')}</p>
            <div className="flex justify-end md:col-span-2">
              <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
                {t('save')}
              </button>
            </div>
          </form>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t('bookingsLocked')}</p>
        )}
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

          <div id="orders" className="grid gap-3 rounded-lg border p-3 md:col-span-2 md:grid-cols-2" data-testid="orders-settings">
            <p className="text-sm font-semibold md:col-span-2">{t('ordersTitle')}</p>
            {canOrder ? (
              <>
                {([
                  ['ordersEnabled', menu.ordersEnabled],
                  ['waiterCall', menu.waiterCall],
                  ['deliveryEnabled', menu.deliveryEnabled],
                ] as const).map(([key, value]) => (
                  <label key={key} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                    <span>{t(key)}</span>
                    <input type="checkbox" name={key} defaultChecked={value} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                  </label>
                ))}
                <label className="field">
                  <span className="text-sm font-medium">{t('deliveryFee')}</span>
                  <input name="deliveryFee" type="number" min={0} step="0.5" defaultValue={menu.deliveryFee} className="input" dir="ltr" />
                  <span className="hint-text">{t('deliveryFeeHint')}</span>
                </label>
                <label className="field">
                  <span className="text-sm font-medium">{t('deliveryMin')}</span>
                  <input name="deliveryMin" type="number" min={0} step="1" defaultValue={menu.deliveryMin || ''} placeholder="0" className="input" dir="ltr" />
                  <span className="hint-text">{t('deliveryMinHint')}</span>
                </label>
                <label className="field md:col-span-2">
                  <span className="text-sm font-medium">{t('deliveryArea')}</span>
                  <input name="deliveryArea" maxLength={160} defaultValue={menu.deliveryArea} placeholder={t('deliveryAreaPlaceholder')} className="input" />
                  <span className="hint-text">{t('deliveryAreaHint')}</span>
                </label>
                <div className="grid gap-3 rounded-lg border border-dashed p-3 md:col-span-2 md:grid-cols-2" data-testid="charges-settings">
                  <p className="text-sm font-semibold md:col-span-2">{t('chargesTitle')}</p>
                  <label className="field">
                    <span className="text-sm font-medium">{t('taxRate')}</span>
                    <input name="taxRate" type="number" min={0} max={30} step="0.5" defaultValue={menu.taxRate || ''} placeholder="0" className="input" dir="ltr" />
                    <span className="hint-text">{t('taxRateHint')}</span>
                  </label>
                  <label className="field">
                    <span className="text-sm font-medium">{t('serviceRate')}</span>
                    <input name="serviceRate" type="number" min={0} max={30} step="0.5" defaultValue={menu.serviceRate || ''} placeholder="0" className="input" dir="ltr" />
                    <span className="hint-text">{t('serviceRateHint')}</span>
                  </label>
                  <label className="field md:col-span-2">
                    <span className="text-sm font-medium">{t('chargesMode')}</span>
                    <select name="chargesIncluded" defaultValue={menu.chargesIncluded ? 'included' : 'extra'} className="input">
                      <option value="extra">{t('chargesExclusive')}</option>
                      <option value="included">{t('chargesIncludedOption')}</option>
                    </select>
                    <span className="hint-text">{t('chargesModeHint')}</span>
                  </label>
                </div>
              </>
            ) : (
              <>
                {/* keep the saved switches as they are while the plan has no ordering */}
                {menu.ordersEnabled ? <input type="hidden" name="ordersEnabled" value="on" /> : null}
                {menu.waiterCall ? <input type="hidden" name="waiterCall" value="on" /> : null}
                {menu.deliveryEnabled ? <input type="hidden" name="deliveryEnabled" value="on" /> : null}
                <input type="hidden" name="deliveryFee" value={menu.deliveryFee} />
                <input type="hidden" name="deliveryMin" value={menu.deliveryMin} />
                <input type="hidden" name="deliveryArea" value={menu.deliveryArea} />
                <input type="hidden" name="taxRate" value={menu.taxRate} />
                <input type="hidden" name="serviceRate" value={menu.serviceRate} />
                <input type="hidden" name="chargesIncluded" value={menu.chargesIncluded ? 'included' : 'extra'} />
                <p className="text-sm text-muted-foreground md:col-span-2">
                  {t('ordersLocked')}{' '}
                  <a href="/billing" className="font-semibold text-primary underline-offset-2 hover:underline">{t('ordersLockedCta')}</a>
                </p>
              </>
            )}
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('save')}</button>
        </div>
      </form>
    </div>
  );
}
