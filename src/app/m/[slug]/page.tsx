import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { MapPin, Phone, Sparkles } from 'lucide-react';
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

  const initials = menu.merchant.name.trim().slice(0, 1);

  return (
    <div className={`min-h-screen w-full ${skin.page}`} style={{ ['--menu-bg' as string]: theme.menu.bg }}>
      <style dangerouslySetInnerHTML={{ __html: `:root{${menuThemeCss(theme.id)}}` }} />
      {/* The header sits on the theme's card colour with a strip of the restaurant's own colour on top. */}
      <header className="relative border-b border-[var(--menu-border)] bg-[var(--menu-card)]">
        <div aria-hidden className="h-1.5 w-full" style={{ backgroundColor: brand }} />
        <div className="mx-auto flex w-full max-w-5xl items-start justify-between gap-4 px-5 pb-5 pt-6 sm:px-8 sm:pt-10">
          <div className="flex min-w-0 items-center gap-4">
            {menu.merchant.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={menu.merchant.logo_url}
                alt=""
                className="h-16 w-16 shrink-0 rounded-2xl bg-white object-contain p-1.5 shadow-sm sm:h-20 sm:w-20"
              />
            ) : (
              <span
                className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl text-2xl font-extrabold sm:h-20 sm:w-20 sm:text-3xl"
                style={{ backgroundColor: brand, color: onBrand(brand) }}
                aria-hidden
              >
                {initials}
              </span>
            )}
            <div className="min-w-0">
              <h1 className="text-[26px] font-extrabold leading-tight sm:text-[34px]">{menu.merchant.name}</h1>
              <p className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] ${skin.muted}`}>
                {menu.branch.name !== menu.merchant.name || menu.branch.city ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {menu.branch.name !== menu.merchant.name ? menu.branch.name : null}
                    {menu.branch.city ? `${menu.branch.name !== menu.merchant.name ? '، ' : ''}${menu.branch.city}` : ''}
                  </span>
                ) : null}
                {menu.branch.phone ? (
                  <a href={`tel:${menu.branch.phone}`} className="inline-flex items-center gap-1 hover:underline" dir="ltr">
                    <Phone className="h-3.5 w-3.5" />
                    {menu.branch.phone}
                  </a>
                ) : null}
              </p>
            </div>
          </div>
          <LocaleSwitcher />
        </div>
        {menuSettings.welcome ? (
          <p className={`mx-auto w-full max-w-5xl px-5 pb-4 text-sm leading-7 sm:px-8 ${skin.muted}`}>{menuSettings.welcome}</p>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-5xl pb-12">
        {menu.sections.length === 0 ? (
          <p className={`px-5 py-16 text-center text-sm ${skin.muted}`}>{t('empty')}</p>
        ) : (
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
        )}

        {menu.loyalty_slug ? (
          <section className={`mx-5 mt-10 flex flex-col gap-4 rounded-3xl border p-5 sm:mx-8 sm:flex-row sm:items-center sm:justify-between ${skin.divider}`}
            style={{ backgroundColor: `${brand}14` }}
          >
            <div>
              <p className="flex items-center gap-2 text-base font-bold">
                <Sparkles className="h-4 w-4" style={{ color: brand }} />
                {t('loyaltyTitle')}
              </p>
              <p className={`mt-1 text-sm leading-7 ${skin.muted}`}>{t('loyaltyText')}</p>
            </div>
            <Link
              href={joinPath(menu.loyalty_slug)}
              className="inline-flex shrink-0 justify-center rounded-xl px-5 py-2.5 text-sm font-bold"
              style={{ backgroundColor: brand, color: onBrand(brand) }}
            >
              {t('loyaltyCta')}
            </Link>
          </section>
        ) : null}
      </main>
    </div>
  );
}
