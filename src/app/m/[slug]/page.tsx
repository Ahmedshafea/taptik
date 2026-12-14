import Link from 'next/link';
import { tableKeyValid } from '@/lib/table-link';
import { SavedCardLink } from '@/components/saved-card';
import { socialLink } from '@/lib/socials';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Sparkles } from 'lucide-react';
import { getPublicMenu, getStaffByUserId } from '@/lib/repo';
import { currentUser } from '@/lib/auth';
import { brandColorFor, isBrandColor, onBrand } from '@/lib/brand';
import { getAppSettings, getMerchantTheme, listBranchTables } from '@/lib/repo';
import { themeById } from '@/lib/themes';
import { clock12, menuOpenState, weekdayName } from '@/lib/hours';
import { offerState, shopClock } from '@/lib/offers';
import { merchantTimeZone } from '@/lib/timezone';

import { isMenuTemplateId, menuTemplateById, menuTemplateCss } from '@/lib/menu-templates';
import { joinPath } from '@/lib/slug';
import LocaleSwitcher from '@/components/locale-switcher';
import { MenuOrder } from './menu-order';
import { MyOrders } from '@/components/my-orders';
import { InstallMenuPrompt } from '@/components/install-app';
import { menuAppInfo } from '@/lib/menu-app';
import { TAPTIK_ICON } from '@/lib/card-icon';
import { getEntitlement, menuIsOpen } from '@/lib/billing/entitlements';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const info = await menuAppInfo(slug);
  if (!info) return { title: 'Menu' };
  const icon = info.logo ? `${info.slugPath}/icon?size=180&v=${info.iconVersion}` : TAPTIK_ICON;
  return {
    title: `${info.menu.merchant.name} · ${info.menu.branch.name}`,
    // the menu installs as the restaurant's own app
    manifest: `${info.slugPath}/manifest.webmanifest`,
    icons: { apple: icon },
    appleWebApp: { capable: true, title: info.name, statusBarStyle: 'default' as const },
  };
}

export async function generateViewport({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const info = await menuAppInfo(slug);
  return { themeColor: info?.brand ?? '#0f5c4f' };
}

export default async function PublicMenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ table?: string; k?: string; preview?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const tableParam = String(query.table ?? '').trim().slice(0, 20);
  let menu = await getPublicMenu(slug);
  if (!menu) notFound();

  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('publicMenu');

  // independent reads, sent together; `plan` is what the shop's plan includes
  // (ordering with delivery, and loyalty, are paid extras)
  const [themeId, appSettings, plan, tables] = await Promise.all([
    getMerchantTheme(menu.merchant.id),
    getAppSettings(menu.merchant.id),
    getEntitlement(menu.merchant.id),
    listBranchTables(menu.merchant.id, menu.branch.id),
  ]);

  // a guest reading in English sees the shop's English name and branch address, when the owner wrote them
  if (locale === 'en') {
    menu = {
      ...menu,
      merchant: { ...menu.merchant, name: appSettings.menu.nameEn || menu.merchant.name },
      branch: { ...menu.branch, address: menu.branch.address_en || menu.branch.address },
    };
  }
  const theme = themeById(themeId);
  const { menu: menuSettings, bookings: bookingSettings } = appSettings;
  // a shop waiting for activation, or past its paid time, shows no menu to guests
  // the shop's own staff still see it, to set it up before activation
  const viewer = menuIsOpen(plan) ? null : await currentUser();
  const ownStaff = viewer ? (await getStaffByUserId(viewer.id))?.merchant_id === menu.merchant.id : false;
  if (!menuIsOpen(plan) && !ownStaff) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f6f8f7] p-6 text-center" data-testid="menu-closed">
        <div className="max-w-sm space-y-2">
          <p className="text-lg font-bold">{menu.merchant.name}</p>
          <p className="text-sm text-[#5b6b68]">{t('closedNow')}</p>
          <p className="text-sm text-[#5b6b68]">{t('closedHint')}</p>
        </div>
        <div className="w-full max-w-sm">
          <MyOrders slug={slug} brand="#0f5c4f" onBrand="#ffffff" />
        </div>
      </main>
    );
  }
  const canOrder = plan.features.includes('orders') && menuSettings.ordersEnabled;
  // the same switch the booking page checks, so the link never opens a closed page
  const canBook = canOrder && bookingSettings.enabled;
  const canJoin = plan.features.includes('loyalty');
  const hours = menuOpenState(menuSettings, menu.merchant.timezone);
  // a box that follows an offer shows only while that offer is switched on and running
  const promoOffer = menuSettings.promoOfferId ? [...(menu.offers ?? []), ...(menu.order_offers ?? [])].find((offer) => offer.id === menuSettings.promoOfferId) : null;
  const promoShown = Boolean(menuSettings.promoTitle) && (!menuSettings.promoOfferId || (promoOffer ? offerState(promoOffer, shopClock(merchantTimeZone(menu.merchant))) === 'live' : false));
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
        <MyOrders slug={slug} brand={brand} onBrand={brandText} />
        <InstallMenuPrompt
          slug={menu.branch.menu_slug}
          name={menu.merchant.name}
          iconUrl={menu.merchant.logo_url ? `/m/${encodeURIComponent(menu.branch.menu_slug)}/icon?size=96` : TAPTIK_ICON}
          brand={brand}
          onBrand={brandText}
        />
        <MenuOrder
          menu={canJoin ? menu : { ...menu, loyalty_slug: null }}
          brand={brand}
          dark={dark}
          onBrandText={brandText}
          locale={locale}
          showCalories={menuSettings.showCalories}
          showPrepTime={menuSettings.showPrepTime}
          ordersEnabled={canOrder}
          bookHref={canBook ? `/m/${encodeURIComponent(slug)}/book` : null}
          deliveryEnabled={canOrder && menuSettings.deliveryEnabled}
          deliveryFee={menuSettings.deliveryFee}
          offersOnBill={menuSettings.offersOnBill}
          deliveryMin={menuSettings.deliveryMin}
          deliveryArea={menuSettings.deliveryArea}
          deliveryZones={menuSettings.deliveryZones}
          socials={(['instagram', 'facebook', 'tiktok', 'whatsapp'] as const).flatMap((key) => {
            const href = socialLink(key, menuSettings.socials[key], menu.merchant.country);
            return href ? [{ key, href }] : [];
          })}
          charges={{ taxRate: menuSettings.taxRate, serviceRate: menuSettings.serviceRate, included: menuSettings.chargesIncluded }}
          tables={tables}
          initialTable={tableParam}
          tableKey={tableParam && (await tableKeyValid(menu.branch.id, tableParam, query.k)) ? String(query.k) : ''}
          welcome={menuSettings.welcome}
          info={{
            prep: menuSettings.prepMin ? (menuSettings.prepMin === menuSettings.prepMax ? `${menuSettings.prepMin}` : `${menuSettings.prepMin} - ${menuSettings.prepMax}`) : null,
            hours: hours
              ? {
                  open: hours.open,
                  // opening on another day: the day's name before the time
                  time: hours.day === undefined ? clock12(hours.time, locale) : `${weekdayName(hours.day, locale)} ${clock12(hours.time, locale)}`,
                }
              : null,
            promo: promoShown
              ? { title: menuSettings.promoTitle, text: menuSettings.promoText, sectionId: menuSettings.promoSectionId || null }
              : null,
          }}
          localeSwitcher={<LocaleSwitcher />}
          template={template}
          cover={menuSettings.coverUrl || null}
          coverLook={{ x: menuSettings.coverFocusX, y: menuSettings.coverFocusY, fit: menuSettings.coverFit }}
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
            <div className="flex shrink-0 flex-wrap gap-2">
              <SavedCardLink
                merchantId={menu.merchant.id}
                label={t('myCard')}
                className="inline-flex justify-center rounded-xl border px-5 py-2.5 text-sm font-bold"
                style={{ borderColor: brand, color: brand }}
              />
              <Link
                href={joinPath(menu.loyalty_slug)}
                className="inline-flex shrink-0 justify-center rounded-xl px-5 py-2.5 text-sm font-bold"
                style={{ backgroundColor: brand, color: brandText }}
              >
                {t('loyaltyCta')}
              </Link>
            </div>
          </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
