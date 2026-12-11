import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { CalendarDays, Clock, MapPin, Phone, Users } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { listBookingsForDay } from '@/lib/repo';
import { merchantTimeZone } from '@/lib/timezone';
import { clock12 } from '@/lib/hours';
import { isDayKey, shiftDay, shopNow } from '@/lib/bookings';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';
import { LiveRefresh } from '@/components/live-refresh';
import { ActionMenu, ActionMenuItem } from '@/components/ui/action-menu';
import { setBookingStatusAction } from './actions';
import { PrintButton } from '@/components/print-button';
import type { Booking, BookingStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

const STATUS_STYLE: Record<BookingStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-600',
  confirmed: 'bg-emerald-500/15 text-emerald-600',
  seated: 'bg-sky-500/15 text-sky-600',
  cancelled: 'bg-neutral-500/15 text-neutral-500',
  no_show: 'bg-rose-500/15 text-rose-600',
};

/**
 * The shop's booking list: one day at a time, the earliest seating first, with
 * the four moves the floor actually makes (confirm, seat, cancel, no-show).
 */
export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { staff, merchant } = await requireRole(['owner', 'manager', 'cashier']);
  const planLock = await featureBlockReason(merchant.id, 'orders');
  if (planLock) return <PlanLocked feature="orders" reason={planLock} />;

  const t = await getTranslations('bookings');
  const lang = (await getLocale()) === 'en' ? 'en' : 'ar';
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const timeZone = merchantTimeZone(merchant);
  const today = shopNow(timeZone).day;
  const wanted = String((await searchParams).day ?? '');
  const day = isDayKey(wanted) ? wanted : today;

  // a cashier works one branch; the owner and the manager see the whole shop
  const branchId = staff.role === 'cashier' ? staff.branch_id : null;
  const bookings = await listBookingsForDay(staff.merchant_id, day, branchId);

  const dayLabel = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`)
  );
  const waiting = bookings.filter((booking) => booking.status === 'pending').length;
  const seated = bookings.filter((booking) => booking.status === 'seated').length;
  const guests = bookings
    .filter((booking) => booking.status === 'pending' || booking.status === 'confirmed' || booking.status === 'seated')
    .reduce((sum, booking) => sum + booking.party_size, 0);

  const advance = (booking: Booking): { status: BookingStatus; label: string } | null => {
    if (booking.status === 'pending') return { status: 'confirmed', label: t('confirm') };
    if (booking.status === 'confirmed') return { status: 'seated', label: t('seat') };
    return null;
  };

  const isLive = (booking: Booking) => booking.status === 'pending' || booking.status === 'confirmed';

  return (
    <div className="space-y-5 print-plain">
      <div className="no-print">{waiting > 0 ? <LiveRefresh seconds={30} /> : null}</div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="no-print">
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <div className="no-print flex items-center gap-2">
          <Link
            href={`/bookings?day=${shiftDay(day, -1)}`}
            className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            {t('previous')}
          </Link>
          <span className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold" data-testid="booking-day">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
            {dayLabel}
          </span>
          <Link
            href={`/bookings?day=${shiftDay(day, 1)}`}
            className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
          >
            {t('next')}
          </Link>
          {staff.role === 'owner' ? (
            <Link href="/bookings/settings" className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted" data-testid="booking-settings-link">
              {t('settingsLink')}
            </Link>
          ) : null}
          {day !== today ? (
            <Link href="/bookings" className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted">
              {t('today')}
            </Link>
          ) : null}
          <PrintButton label={t('printDay')} />
        </div>
      </div>

      {/* what the sheet says on paper: which shop, which day, how many */}
      <div className="print-only">
        <p className="text-sm font-extrabold">{merchant.name}</p>
        <p className="text-xs">
          {t('sheetTitle')} · {dayLabel}
        </p>
        <p className="text-xs">{t('sheetCounts', { waiting, guests, seated })}</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          { label: t('waiting', { n: waiting }), value: waiting },
          { label: t('guests', { n: guests }), value: guests },
          { label: t('seated', { n: seated }), value: seated },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border bg-card px-3 py-2">
            <p className="num text-lg font-extrabold">{stat.value}</p>
            <p className="text-[11px] text-muted-foreground">{stat.label}</p>
          </div>
        ))}
      </div>

      {bookings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="text-sm font-medium">{t('empty')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('emptyHint')}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {bookings.map((booking) => {
            const next = advance(booking);
            return (
              <li
                key={booking.id}
                data-testid={`booking-${booking.reference}`}
                className="rounded-2xl border border-border bg-card p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-bold">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      <span dir="ltr">{clock12(booking.booking_time, lang)}</span>
                      <span className="text-muted-foreground">·</span>
                      <span className="flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-muted-foreground" />
                        {booking.party_size}
                      </span>
                      <span dir="ltr" className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-bold tracking-wider">
                        {booking.reference}
                      </span>
                    </p>
                    <p className="mt-1 truncate text-sm font-semibold">{booking.customer_name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <a href={`tel:${booking.customer_phone}`} dir="ltr" className="flex items-center gap-1 font-semibold underline">
                        <Phone className="h-3 w-3" />
                        {booking.customer_phone}
                      </a>
                      {booking.branch_name ? (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {booking.branch_name}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS_STYLE[booking.status]}`}>
                    {t(`status.${booking.status}` as never)}
                  </span>
                </div>

                {booking.note ? (
                  <p className="mt-2 rounded-lg bg-muted/60 p-2 text-xs">
                    {t('note')}: {booking.note}
                  </p>
                ) : null}

                {isLive(booking) ? (
                  <div className="no-print mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                    {next ? (
                      <form action={setBookingStatusAction}>
                        <input type="hidden" name="id" value={booking.id} />
                        <input type="hidden" name="status" value={next.status} />
                        <button className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
                          {next.label}
                        </button>
                      </form>
                    ) : (
                      <span />
                    )}
                    <ActionMenu label={t('actions')}>
                      <ActionMenuItem>
                        <form action={setBookingStatusAction}>
                          <input type="hidden" name="id" value={booking.id} />
                          <input type="hidden" name="status" value="no_show" />
                          <button type="submit">{t('noShow')}</button>
                        </form>
                      </ActionMenuItem>
                      <ActionMenuItem className="text-destructive">
                        <form action={setBookingStatusAction}>
                          <input type="hidden" name="id" value={booking.id} />
                          <input type="hidden" name="status" value="cancelled" />
                          <button type="submit" className="text-destructive">
                            {t('cancel')}
                          </button>
                        </form>
                      </ActionMenuItem>
                    </ActionMenu>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
