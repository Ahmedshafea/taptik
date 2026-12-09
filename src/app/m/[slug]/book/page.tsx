import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { CalendarCheck, MapPin } from 'lucide-react';
import { bookingLoad, getAppSettings, getMerchantTheme, getPublicMenu } from '@/lib/repo';
import { brandColorFor, isBrandColor, onBrand } from '@/lib/brand';
import { menuThemeCss, themeById } from '@/lib/themes';
import { getEntitlement, menuIsOpen } from '@/lib/billing/entitlements';
import { phonePlaceholder } from '@/lib/phone';
import { DEFAULT_OPENING, freeSlots, isClock, shopNow, shiftDay, slotsForDay } from '@/lib/bookings';
import { BookingForm } from './booking-form';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = await getPublicMenu(slug);
  const t = await getTranslations('publicBooking');
  return { title: menu ? `${t('title')} · ${menu.merchant.name}` : t('title') };
}

/**
 * Public: book a table at one branch. Reached from the branch's menu page, which
 * is what the table QR code opens, so a guest sitting down (or planning to) can
 * hold a table without a phone call.
 */
export default async function BookTablePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const menu = await getPublicMenu(slug);
  if (!menu) notFound();

  const t = await getTranslations('publicBooking');
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const theme = themeById(await getMerchantTheme(menu.merchant.id));
  const settings = await getAppSettings(menu.merchant.id);
  const plan = await getEntitlement(menu.merchant.id);
  const rules = settings.bookings;
  const brand = isBrandColor(menu.merchant.brand_color) ? await brandColorFor(menu.merchant) : theme.menu.primary;

  const shell = (children: React.ReactNode) => (
    <div style={{ backgroundColor: theme.menu.bg, minHeight: '100vh' }}>
      <style dangerouslySetInnerHTML={{ __html: `:root{${menuThemeCss(theme.id)}}` }} />
      <main className="mx-auto w-full max-w-md pb-12 sm:max-w-lg" style={{ color: theme.menu.fg }}>
        <header className="px-4 pt-6 text-center">
          <span
            className="mx-auto grid h-12 w-12 place-items-center rounded-full"
            style={{ backgroundColor: `${brand}22`, color: brand }}
          >
            <CalendarCheck className="h-6 w-6" />
          </span>
          <p className="mt-3 text-xs" style={{ color: theme.menu.muted }}>
            {menu.merchant.name}
          </p>
          <h1 className="mt-1 text-xl font-extrabold">{t('title')}</h1>
          <p className="mt-1 flex flex-wrap items-center justify-center gap-1 text-xs" style={{ color: theme.menu.muted }}>
            <MapPin className="h-3.5 w-3.5" />
            {[menu.branch.name, menu.branch.address].filter(Boolean).join(' · ')}
          </p>
        </header>
        {children}
        <p className="mt-5 text-center text-xs">
          <Link href={`/m/${encodeURIComponent(slug)}`} className="font-bold underline-offset-2 hover:underline" style={{ color: brand }}>
            {t('backToMenu')}
          </Link>
        </p>
      </main>
    </div>
  );

  // the switch in settings and the shop's plan decide whether guests may book
  if (!menuIsOpen(plan) || !plan.features.includes('orders') || !rules.enabled) {
    return shell(
      <div
        className="mx-4 mt-5 rounded-2xl border p-5 text-center text-sm"
        style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}
        data-testid="booking-closed"
      >
        <p className="font-bold">{t('closed')}</p>
        <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>
          {t('closedHint')}
        </p>
      </div>
    );
  }

  const opensAt = isClock(settings.menu.opensAt) ? settings.menu.opensAt : DEFAULT_OPENING.opensAt;
  const closesAt = isClock(settings.menu.closesAt) ? settings.menu.closesAt : DEFAULT_OPENING.closesAt;
  const slots = slotsForDay({
    opensAt,
    closesAt,
    slotMinutes: rules.slotMinutes,
    turnMinutes: rules.turnMinutes,
  });
  const now = shopNow(menu.merchant.timezone);
  const days = Array.from({ length: rules.daysAhead + 1 }, (_, index) => shiftDay(now.day, index));
  const party = Math.min(2, rules.partyMax);

  const freeFor = async (day: string) => {
    const load = await bookingLoad(menu.merchant.id, menu.branch.id, day);
    return freeSlots({
      slots,
      load,
      capacity: rules.capacity,
      turnMinutes: rules.turnMinutes,
      party,
      opensAt,
      notBeforeMinutes: day === now.day ? now.minutes + rules.leadMinutes : null,
    });
  };

  // open on the first day that still has a table, so the guest sees times at once
  let initialDay = days[0];
  let initialSlots = await freeFor(initialDay);
  for (const day of days.slice(1, 8)) {
    if (initialSlots.length > 0) break;
    const free = await freeFor(day);
    if (free.length > 0) {
      initialDay = day;
      initialSlots = free;
    }
  }

  return shell(
    <div
      className="mx-4 mt-5 rounded-2xl border p-4"
      style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}
    >
      <p className="mb-4 text-xs" style={{ color: theme.menu.muted }}>
        {t('subtitle')}
      </p>
      <BookingForm
        slug={slug}
        days={days}
        initialDay={initialDay}
        initialSlots={initialSlots}
        initialParty={party}
        partyMax={rules.partyMax}
        phoneExample={phonePlaceholder(menu.merchant.country)}
        brand={brand}
        onBrand={onBrand(brand)}
        card={theme.menu.card}
        border={theme.menu.border}
        muted={theme.menu.muted}
        fg={theme.menu.fg}
      />
    </div>
  );
}
