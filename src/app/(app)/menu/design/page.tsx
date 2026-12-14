import { getLocale, getTranslations } from 'next-intl/server';
import { Check } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { brandColorFor } from '@/lib/brand';
import { getAppSettings, listBranches } from '@/lib/repo';
import { ImageFileInput } from '@/components/image-file-input';
import { MENU_TEMPLATES, menuTemplateById } from '@/lib/menu-templates';
import { saveCoverAction, saveCoverLookAction, saveShopLogoAction, setMenuTemplateAction } from '../../settings/store-actions';
import { COVER_SHAPES } from '@/components/menu-cover';
import { CoverEditor } from './cover-editor';
import { MenuColorForm } from '../../settings/own-forms';
import { MenuTabs } from '../tabs';

export const dynamic = 'force-dynamic';

/** How the guests' menu looks: its design, its colour and mode, and the cover photo. */
export default async function MenuDesignPage({ searchParams }: { searchParams: Promise<{ saved?: string; coverError?: string; logoError?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('menuSettings');
  const tSettings = await getTranslations('settings');
  const locale = await getLocale();
  const query = await searchParams;
  const saved = query.saved === '1';
  const coverError = query.coverError === 'type' ? 'coverType' : query.coverError === 'size' ? 'coverSize' : null;
  const logoError = query.logoError === 'type' ? 'coverType' : query.logoError === 'size' ? 'coverSize' : null;
  const { menu } = await getAppSettings(merchant.id);
  const branches = await listBranches(merchant.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('designTitle')}</h1>
          <p className="page-subtitle">{t('designSubtitle')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>
      <MenuTabs isOwner />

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

      <section id="colors" className="rounded-xl border bg-card p-4">
        <h2 className="text-base font-semibold">{tSettings('appearance')}</h2>
        <div className="mt-3 max-w-2xl">
          <MenuColorForm merchant={merchant} effectiveColor={await brandColorFor(merchant)} />
        </div>
      </section>

      <section id="logo" className="rounded-xl border bg-card p-4" data-testid="shop-logo">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{t('logo')}</h2>
          <p className="hint-text">{t('logoHint')}</p>
        </div>
        {logoError ? <p className="error-text mt-2">{t(logoError)}</p> : null}
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted text-2xl font-bold text-muted-foreground">
            {merchant.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={merchant.logo_url} alt="" className="h-full w-full object-contain" />
            ) : (
              merchant.name.trim().charAt(0)
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form action={saveShopLogoAction} className="flex flex-wrap items-center gap-2">
              <ImageFileInput name="logo" maxBytes={4_000_000} tooLarge={t('coverSize')} className="max-w-full text-xs file:me-2 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-xs" />
              <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{t('logoUpload')}</button>
            </form>
            {merchant.logo_url ? (
              <form action={saveShopLogoAction}>
                <input type="hidden" name="remove" value="1" />
                <button type="submit" className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/10">{t('logoRemove')}</button>
              </form>
            ) : null}
          </div>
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
              <img src={menu.coverUrl} alt="" className="h-full w-full object-contain" />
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
        {menu.coverUrl ? (
          <CoverEditor
            key={menu.coverUrl}
            src={menu.coverUrl}
            initial={{ x: menu.coverFocusX, y: menu.coverFocusY, fit: menu.coverFit }}
            shape={COVER_SHAPES[menuTemplateById(menu.template).header]}
            action={saveCoverLookAction}
            labels={{
              pickTitle: t('coverPickTitle'),
              pickHint: t('coverPickHint'),
              fitCrop: t('coverFitCrop'),
              fitCropHint: t('coverFitCropHint'),
              fitFull: t('coverFitFull'),
              fitFullHint: t('coverFitFullHint'),
              phone: t('coverOnPhone'),
              computer: t('coverOnComputer'),
              save: t('coverLookSave'),
            }}
          />
        ) : null}
      </section>
    </div>
  );
}
