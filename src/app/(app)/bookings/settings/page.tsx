import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowRight } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { hasFeature } from '@/lib/billing/entitlements';
import { getAppSettings } from '@/lib/repo';
import { saveBookingSettingsAction } from '../../settings/store-actions';

export const dynamic = 'force-dynamic';

/** The booking rules, next to the bookings they govern. */
export default async function BookingSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('menuSettings');
  const tBookings = await getTranslations('bookings');
  const saved = (await searchParams).saved === '1';
  const { bookings } = await getAppSettings(merchant.id);
  const canOrder = await hasFeature(merchant.id, 'orders');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/bookings" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline">
            <ArrowRight className="h-3.5 w-3.5 ltr:rotate-180" />
            {tBookings('backToBookings')}
          </Link>
          <h1 className="page-title">{t('bookingsTitle')}</h1>
          <p className="page-subtitle">{t('bookingsHint')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>

      <section id="bookings" className="rounded-xl border bg-card p-4" data-testid="booking-settings">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{t('bookingsTitle')}</h2>
          <p className="hint-text">{t('bookingsHint')}</p>
        </div>
        {canOrder ? (
          <form action={saveBookingSettingsAction} className="mt-3 grid gap-3 md:grid-cols-2">
            <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm md:col-span-2">
              <span>{t('bookingEnabled')}</span>
              <input
                type="checkbox"
                name="bookingEnabled"
                defaultChecked={bookings.enabled}
                className="h-4 w-4 accent-[hsl(var(--primary))]"
              />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingSlot')}</span>
              <input name="slotMinutes" type="number" min={10} max={120} step={5} defaultValue={bookings.slotMinutes} className="input" dir="ltr" />
              <span className="hint-text">{t('bookingSlotHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingTurn')}</span>
              <input name="turnMinutes" type="number" min={15} max={240} step={15} defaultValue={bookings.turnMinutes} className="input" dir="ltr" />
              <span className="hint-text">{t('bookingTurnHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingCapacity')}</span>
              <input name="capacity" type="number" min={1} max={2000} step={1} defaultValue={bookings.capacity} className="input" dir="ltr" />
              <span className="hint-text">{t('bookingCapacityHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingPartyMax')}</span>
              <input name="partyMax" type="number" min={1} max={50} step={1} defaultValue={bookings.partyMax} className="input" dir="ltr" />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingDaysAhead')}</span>
              <input name="daysAhead" type="number" min={0} max={60} step={1} defaultValue={bookings.daysAhead} className="input" dir="ltr" />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('bookingLead')}</span>
              <input name="leadMinutes" type="number" min={0} max={240} step={15} defaultValue={bookings.leadMinutes} className="input" dir="ltr" />
            </label>
            <label className="field md:col-span-2">
              <span className="text-sm font-medium">{t('bookingConfirm')}</span>
              <select name="confirmMode" defaultValue={bookings.confirmMode} className="input">
                <option value="auto">{t('bookingConfirmAuto')}</option>
                <option value="manual">{t('bookingConfirmManual')}</option>
              </select>
            </label>
            <p className="hint-text md:col-span-2">{t('bookingLinkHint')}</p>
            <div className="flex justify-end md:col-span-2">
              <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
                {t('save')}
              </button>
            </div>
          </form>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t('bookingsLocked')}</p>
        )}
      </section>
    </div>
  );
}
