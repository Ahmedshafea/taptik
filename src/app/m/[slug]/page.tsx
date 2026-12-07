import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Sparkles } from 'lucide-react';
import { getPublicMenu } from '@/lib/repo';
import { brandColorFor, isBrandColor, onBrand } from '@/lib/brand';
import { getAppSettings, getMerchantTheme, listBranchTables } from '@/lib/repo';
import { themeById } from '@/lib/themes';
import { clock12, openState } from '@/lib/hours';

/** The menu's surface is the same for every shop; only the brand colour changes. */
const MENU_SURFACE = [
  '--menu-bg:#f8fafc',
  '--menu-card:#ffffff',
  '--menu-fg:#0f172a',
  '--menu-muted:#64748b',
  '--menu-border:#e2e8f0',
].join(';');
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
  const hours = openState(menuSettings.opensAt, menuSettings.closesAt, menu.merchant.timezone);
  // White-label: a neutral light page, the restaurant's colour on buttons and accents only.
  const customBrand = isBrandColor(menu.merchant.brand_color);
  const brand = customBrand ? await brandColorFor(menu.merchant) : theme.app.primary;
  const brandText = customBrand ? onBrand(brand) : theme.app.primaryFg;
  const dark = false;
  const skin = {
    page: 'bg-[var(--menu-bg)] text-[var(--menu-fg)]',
    card: 'bg-[var(--menu-card)] border border-[var(--menu-border)]',
    soft: 'bg-[var(--menu-card)]',
    muted: 'text-[var(--menu-muted)]',
    chip: 'border-[var(--menu-border)] text-[var(--menu-muted)]',
    divider: 'border-[var(--menu-border)]',
  };

  return (
    <div className={`min-h-screen w-full ${skin.page}`} >
      <style dangerouslySetInnerHTML={{ __html: `:root{${MENU_SURFACE}}` }} />
      <main className="w-full pb-12">
        <MenuOrder
          menu={menu}
          brand={brand}
          dark={dark}
          onBrandText={brandText}
          locale={locale}
          showCalories={menuSettings.showCalories}
          showPrepTime={menuSettings.showPrepTime}
          ordersEnabled={menuSettings.ordersEnabled}
          deliveryEnabled={menuSettings.deliveryEnabled}
          deliveryFee={menuSettings.deliveryFee}
          tables={tables}
          initialTable={tableParam}
          welcome={menuSettings.welcome}
          info={{
            prep: menuSettings.prepMin ? (menuSettings.prepMin === menuSettings.prepMax ? `${menuSettings.prepMin}` : `${menuSettings.prepMin} - ${menuSettings.prepMax}`) : null,
            hours: hours ? { open: hours.open, time: clock12(hours.time, locale) } : null,
            promo: menuSettings.promoTitle
              ? { title: menuSettings.promoTitle, text: menuSettings.promoText, sectionId: menuSettings.promoSectionId || null }
              : null,
          }}
          localeSwitcher={<LocaleSwitcher />}
        />
        {menu.sections.length === 0 ? (
          <p className={`px-5 py-16 text-center text-sm ${skin.muted}`}>{t('empty')}</p>
        ) : null}

        {menu.loyalty_slug ? (
          <div className="mx-auto mt-10 w-full max-w-6xl px-4 sm:px-8">
          <section className={`flex flex-col gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between ${skin.divider}`}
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
              style={{ backgroundColor: brand, color: brandText }}
            >
              {t('loyaltyCta')}
            </Link>
          </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
