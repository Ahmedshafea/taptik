import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { MapPin, Phone, Sparkles, UtensilsCrossed } from 'lucide-react';
import { getPublicMenu } from '@/lib/repo';
import { brandColorFor, isBrandColor, onBrand } from '@/lib/brand';
import { getAppSettings, getMerchantTheme, listBranchTables } from '@/lib/repo';
import { menuThemeCss, themeById } from '@/lib/themes';
import { joinPath } from '@/lib/slug';
import LocaleSwitcher from '@/components/locale-switcher';
import { MenuOrder } from './menu-order';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = await getPublicMenu(slug);
  if (!menu) return { title: 'Menu' };
  return { title: `${menu.merchant.name} · ${menu.branch.name}` };
}

export default async function PublicMenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ table?: string }>;
}) {
  const { slug } = await params;
  const tableParam = String((await searchParams).table ?? '').trim().slice(0, 20);
  const menu = await getPublicMenu(slug);
  if (!menu) notFound();

  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('publicMenu');

  const theme = themeById(await getMerchantTheme(menu.merchant.id));
  const { menu: menuSettings } = await getAppSettings(menu.merchant.id);
  const tables = await listBranchTables(menu.merchant.id, menu.branch.id);
  const brand = isBrandColor(menu.merchant.brand_color) ? await brandColorFor(menu.merchant) : theme.menu.primary;
  const dark = theme.menuDark;
  const skin = {
    page: 'bg-[var(--menu-bg)] text-[var(--menu-fg)]',
    card: 'bg-[var(--menu-card)] border border-[var(--menu-border)]',
    soft: 'bg-[var(--menu-card)]',
    muted: 'text-[var(--menu-muted)]',
    chip: 'border-[var(--menu-border)] text-[var(--menu-muted)]',
    divider: 'border-[var(--menu-border)]',
  };

  return (
    <div className={`min-h-screen w-full ${skin.page}`} style={{ ['--menu-bg' as string]: theme.menu.bg }}>
      <style dangerouslySetInnerHTML={{ __html: `:root{${menuThemeCss(theme.id)}}` }} />
    <main className="mx-auto w-full max-w-2xl pb-10 lg:max-w-5xl">
      <header className={`border-b px-4 pb-4 pt-5 ${skin.divider}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {menu.merchant.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={menu.merchant.logo_url}
                alt=""
                className="h-12 w-12 shrink-0 rounded-xl bg-white object-contain p-1"
              />
            ) : (
              <span
                className="grid h-12 w-12 shrink-0 place-items-center rounded-xl"
                style={{ backgroundColor: `${brand}22`, color: brand }}
              >
                <UtensilsCrossed className="h-5 w-5" />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-xl font-extrabold" style={{ color: brand }}>
                {menu.merchant.name}
              </h1>
              <p className={`flex items-center gap-1 text-xs ${skin.muted}`}>
                <MapPin className="h-3.5 w-3.5" />
                {menu.branch.name}
                {menu.branch.city ? ` · ${menu.branch.city}` : ''}
              </p>
            </div>
          </div>
          <LocaleSwitcher />
        </div>

        {menu.branch.phone ? (
          <a
            href={`tel:${menu.branch.phone}`}
            className={`mt-3 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${skin.chip}`}
            dir="ltr"
          >
            <Phone className="h-3.5 w-3.5" />
            {menu.branch.phone}
          </a>
        ) : null}
      </header>

      {menu.sections.length === 0 ? (
        <p className={`px-4 py-10 text-center text-sm ${skin.muted}`}>{t('empty')}</p>
      ) : (
        <>
          <nav
            className={`sticky top-0 z-10 flex gap-2 overflow-x-auto border-b bg-[var(--menu-bg)] px-4 py-2 ${skin.divider}`}
          >
            {menu.sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold ${skin.chip}`}
              >
                {locale === 'en' && section.name_en ? section.name_en : section.name_ar}
              </a>
            ))}
          </nav>

          {menuSettings.welcome ? (
            <p className={`mx-4 mt-4 rounded-xl border px-3 py-2 text-sm ${skin.card} ${skin.muted}`}>{menuSettings.welcome}</p>
          ) : null}
          <MenuOrder
            menu={menu}
            brand={brand}
            dark={dark}
            onBrandText={onBrand(brand)}
            locale={locale}
            showCalories={menuSettings.showCalories}
            showPrepTime={menuSettings.showPrepTime}
            ordersEnabled={menuSettings.ordersEnabled}
            deliveryEnabled={menuSettings.deliveryEnabled}
            deliveryFee={menuSettings.deliveryFee}
            tables={tables}
            initialTable={tableParam}
          />
        </>
      )}

      {menu.loyalty_slug ? (
        <div className={`mx-4 mt-7 rounded-2xl border p-4 ${skin.card}`}>
          <p className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4" style={{ color: brand }} />
            {t('loyaltyTitle')}
          </p>
          <p className={`mt-1 text-xs ${skin.muted}`}>{t('loyaltyText')}</p>
          <Link
            href={joinPath(menu.loyalty_slug)}
            className="mt-3 inline-flex rounded-lg px-4 py-2 text-sm font-bold"
            style={{ backgroundColor: brand, color: onBrand(brand) }}
          >
            {t('loyaltyCta')}
          </Link>
        </div>
      ) : null}

    </main>
    </div>
  );
}
