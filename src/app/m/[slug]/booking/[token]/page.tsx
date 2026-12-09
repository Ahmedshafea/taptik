import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { CalendarCheck, CheckCircle2, Clock, MapPin, Phone, Users } from 'lucide-react';
import { getMerchantTheme, getPublicBooking, getPublicMenu } from '@/lib/repo';
import { brandColorFor, isBrandColor, onBrand } from '@/lib/brand';
import { menuThemeCss, themeById } from '@/lib/themes';
import { clock12 } from '@/lib/hours';
import { maskPhone } from '@/lib/security';
import { PrintButton } from '@/components/print-button';

export const dynamic = 'force-dynamic';

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-500/15 text-amber-600',
  confirmed: 'bg-emerald-500/15 text-emerald-600',
  seated: 'bg-sky-500/15 text-sky-600',
  cancelled: 'bg-rose-500/15 text-rose-600',
  no_show: 'bg-neutral-500/15 text-neutral-500',
};

/**
 * The guest's confirmation. Opened with the token from the link that follows a
 * booking, so the page shows one booking to the person who made it and nobody
 * else: the reference alone opens nothing.
 */
export default async function BookingPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const booking = await getPublicBooking(slug, token);
  if (!booking) notFound();

  const menu = await getPublicMenu(slug);
  const theme = themeById(await getMerchantTheme(booking.merchant_id));
  const brand = menu && isBrandColor(menu.merchant.brand_color) ? await brandColorFor(menu.merchant) : theme.menu.primary;
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('publicBooking');

  const when = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${booking.booking_date}T12:00:00Z`));
  const status = booking.status;
  const headline = status === 'pending' ? t('donePending') : status === 'confirmed' ? t('doneConfirmed') : t(`status.${status}` as never);

  return (
    <div className="print-plain" style={{ backgroundColor: theme.menu.bg, minHeight: '100vh' }}>
      <style dangerouslySetInnerHTML={{ __html: `:root{${menuThemeCss(theme.id)}}` }} />
      <main className="mx-auto w-full max-w-md pb-12 sm:max-w-lg" style={{ color: theme.menu.fg }}>
        <header className="px-4 pt-6 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full" style={{ backgroundColor: `${brand}22`, color: brand }}>
            <CheckCircle2 className="h-7 w-7" />
          </span>
          <h1 className="mt-3 text-lg font-extrabold">{t('doneTitle')}</h1>
          <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>{headline}</p>
        </header>

        <section
          className="mx-4 mt-5 rounded-2xl border p-4"
          style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}
          data-testid="booking-confirmation"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold" style={{ color: theme.menu.muted }}>{t('reference')}</span>
            <span className="rounded-lg px-2.5 py-1 text-sm font-extrabold tracking-[0.2em]" style={{ backgroundColor: `${brand}22`, color: brand }} dir="ltr">
              {booking.reference}
            </span>
          </div>

          <span className={`mt-3 inline-block rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS_STYLE[status] ?? ''}`}>
            {t(`status.${status}` as never)}
          </span>

          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex items-start gap-2">
              <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: brand }} />
              <span>
                <span className="font-semibold">{when}</span>
                <span className="mx-1" style={{ color: theme.menu.muted }}>·</span>
                <span className="font-semibold" dir="ltr">{clock12(booking.booking_time, locale)}</span>
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Users className="mt-0.5 h-4 w-4 shrink-0" style={{ color: brand }} />
              <span>{t('partyLine', { n: booking.party_size })}</span>
            </div>
            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: brand }} />
              <span>{[menu?.merchant.name, booking.branch_name, menu?.branch.address].filter(Boolean).join(' · ')}</span>
            </div>
            <div className="flex items-start gap-2">
              <Phone className="mt-0.5 h-4 w-4 shrink-0" style={{ color: brand }} />
              <span dir="ltr">{maskPhone(booking.customer_phone)}</span>
            </div>
            <div className="flex items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" style={{ color: brand }} />
              <span>{booking.customer_name}</span>
            </div>
          </dl>

          {booking.note ? (
            <p className="mt-3 rounded-xl px-3 py-2 text-xs" style={{ backgroundColor: theme.menu.accent, color: theme.menu.muted }}>
              {booking.note}
            </p>
          ) : null}

          <p className="mt-4 text-[11px]" style={{ color: theme.menu.muted }}>
            {t('keepReference')}
          </p>
        </section>

        <div className="no-print mt-5 flex flex-col items-center gap-2">
          <PrintButton
            label={t('printSheet')}
            className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold"
            style={{ borderColor: theme.menu.border, backgroundColor: theme.menu.card, color: theme.menu.fg }}
          />
          <p className="text-center text-xs">
            <Link href={`/m/${encodeURIComponent(slug)}`} className="font-bold underline-offset-2 hover:underline" style={{ color: brand }}>
              {t('backToMenu')}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
