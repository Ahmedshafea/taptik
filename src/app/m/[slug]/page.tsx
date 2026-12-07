import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Sparkles } from 'lucide-react';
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
      <main className="w-full pb-12">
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
          welcome={menuSettings.welcome}
          localeSwitcher={<LocaleSwitcher />}
        />
        {menu.sections.length === 0 ? (
          <p className={`px-5 py-16 text-center text-sm ${skin.muted}`}>{t('empty')}</p>
        ) : null}

        {menu.loyalty_slug ? (
          <section className={`mx-4 mt-10 flex max-w-6xl lg:mx-auto flex-col gap-4 rounded-3xl border p-5 sm:mx-8 sm:flex-row sm:items-center sm:justify-between ${skin.divider}`}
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
