import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Sparkles } from 'lucide-react';
import { getPublicMenu } from '@/lib/repo';
import { brandColorFor, isBrandColor, onBrand } from '@/lib/brand';
import { getAppSettings, getMerchantTheme, listBranchTables } from '@/lib/repo';
import { themeById } from '@/lib/themes';
import { clock12, openState } from '@/lib/hours';

import { isMenuTemplateId, menuTemplateById, menuTemplateCss } from '@/lib/menu-templates';
import { joinPath } from '@/lib/slug';
import LocaleSwitcher from '@/components/locale-switcher';
import { MenuOrder } from './menu-order';
import { getEntitlement } from '@/lib/billing/entitlements';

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
  searchParams: Promise<{ table?: string; preview?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const tableParam = String(query.table ?? '').trim().slice(0, 20);
  const menu = await getPublicMenu(slug);
  if (!menu) notFound();

  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('publicMenu');

  const theme = themeById(await getMerchantTheme(menu.merchant.id));
  const { menu: menuSettings } = await getAppSettings(menu.merchant.id);
  // what the shop's plan includes: ordering (with delivery) and loyalty are paid extras
  const plan = await getEntitlement(menu.merchant.id);
  const canOrder = plan.features.includes('orders') && menuSettings.ordersEnabled;
  const canJoin = plan.features.includes('loyalty');
  const tables = await listBranchTables(menu.merchant.id, menu.branch.id);
  const hours = openState(menuSettings.opensAt, menuSettings.closesAt, menu.merchant.timezone);
  // The owner's chosen template; ?preview=<id> shows another one without saving it.
  const template = menuTemplateById(isMenuTemplateId(query.preview) ? query.preview : menuSettings.template);
  // A custom brand colour wins; otherwise the template's own colour (the classic one uses the theme).
  const customBrand = isBrandColor(menu.merchant.brand_color);
  const brand = customBrand
    ? await brandColorFor(menu.merchant)
    : template.colors.primary || theme.app.primary;
  const brandText = customBrand ? onBrand(brand) : template.colors.onPrimary || theme.app.primaryFg;
  const dark = template.dark;
  const skin = {
    page: 'bg-[var(--menu-bg)] text-[var(--menu-fg)] [font-family:var(--menu-font-body)]',
    card: 'bg-[var(--menu-card)] border border-[var(--menu-border)]',
    soft: 'bg-[var(--menu-card)]',
    muted: 'text-[var(--menu-muted)]',
    chip: 'border-[var(--menu-border)] text-[var(--menu-muted)]',
    divider: 'border-[var(--menu-border)]',
  };

  return (
    <div className={`min-h-screen w-full ${skin.page}`} >
      <style dangerouslySetInnerHTML={{ __html: `:root{${menuTemplateCss(template)}}` }} />
      <main className="w-full pb-12">
        <MenuOrder
          menu={canJoin ? menu : { ...menu, loyalty_slug: null }}
          brand={brand}
          dark={dark}
          onBrandText={brandText}
          locale={locale}
          showCalories={menuSettings.showCalories}
          showPrepTime={menuSettings.showPrepTime}
          ordersEnabled={canOrder}
          deliveryEnabled={canOrder && menuSettings.deliveryEnabled}
          deliveryFee={menuSettings.deliveryFee}
          deliveryMin={menuSettings.deliveryMin}
          deliveryArea={menuSettings.deliveryArea}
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
          template={template}
          cover={menuSettings.coverUrl || null}
        />
        {menu.sections.every((section) => section.items.length === 0) ? (
          <p className={`px-5 py-16 text-center text-sm ${skin.muted}`}>{t('empty')}</p>
        ) : null}

        {menu.loyalty_slug && canJoin ? (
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
