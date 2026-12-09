'use client';

import { useActionState, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CalendarDays, Loader2, Users } from 'lucide-react';
import { clock12 } from '@/lib/hours';
import { loadSlotsAction, placeBookingAction, type BookingState } from './actions';

const EMPTY: BookingState = {};

/**
 * The guest's booking form. The times come from the server: the page hands over
 * the first day's slots, and every change of day or party asks again, so what is
 * on screen is always what the shop still has room for.
 */
export function BookingForm({
  slug,
  days,
  initialDay,
  initialSlots,
  initialParty,
  partyMax,
  phoneExample,
  brand,
  onBrand,
  card,
  border,
  muted,
  fg,
}: {
  slug: string;
  days: string[];
  initialDay: string;
  initialSlots: string[];
  initialParty: number;
  partyMax: number;
  phoneExample: string;
  brand: string;
  onBrand: string;
  card: string;
  border: string;
  muted: string;
  fg: string;
}) {
  const t = useTranslations('publicBooking');
  const locale = useLocale() === 'en' ? 'en' : 'ar';
  const [state, formAction, pending] = useActionState<BookingState, FormData>(placeBookingAction, EMPTY);
  const [day, setDay] = useState(initialDay);
  const [party, setParty] = useState(initialParty);
  const [slots, setSlots] = useState<string[]>(initialSlots);
  const [time, setTime] = useState('');
  const [loading, startTransition] = useTransition();

  const dayLabel = (value: string) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${value}T12:00:00Z`));

  const choose = (nextDay: string, nextParty: number) => {
    setDay(nextDay);
    setParty(nextParty);
    setTime('');
    startTransition(async () => {
      const result = await loadSlotsAction(slug, nextDay, nextParty);
      setSlots(result.slots ?? []);
    });
  };

  const field = 'mt-1 w-full rounded-xl border px-3 py-2.5 text-sm outline-none';

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="booking_date" value={day} />
      <input type="hidden" name="booking_time" value={time} />
      <input type="hidden" name="party_size" value={party} />

      {state.error ? (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
          {(t as unknown as (key: string, values?: Record<string, string>) => string)(
            `errors.${state.error}`,
            { example: phoneExample }
          )}
        </p>
      ) : null}

      <section className="space-y-2">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <CalendarDays className="h-4 w-4" style={{ color: brand }} />
          {t('dateLabel')}
        </p>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {days.map((value) => {
            const active = value === day;
            return (
              <button
                key={value}
                type="button"
                onClick={() => choose(value, party)}
                aria-pressed={active}
                data-testid={`booking-day-${value}`}
                className="shrink-0 rounded-xl border px-3 py-2 text-xs font-bold"
                style={
                  active
                    ? { backgroundColor: brand, borderColor: brand, color: onBrand }
                    : { backgroundColor: card, borderColor: border, color: fg }
                }
              >
                {dayLabel(value)}
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <label className="flex items-center gap-1.5 text-sm font-bold" htmlFor="booking-party">
          <Users className="h-4 w-4" style={{ color: brand }} />
          {t('partyLabel')}
        </label>
        <select
          id="booking-party"
          value={party}
          onChange={(event) => choose(day, Number(event.target.value))}
          className={field}
          style={{ backgroundColor: card, borderColor: border, color: fg }}
        >
          {Array.from({ length: partyMax }, (_, index) => index + 1).map((size) => (
            <option key={size} value={size}>
              {t('partyOption', { n: size })}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-2">
        <p className="text-sm font-bold">{t('timeLabel')}</p>
        {loading ? (
          <p className="flex items-center gap-2 text-xs" style={{ color: muted }}>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {t('loadingTimes')}
          </p>
        ) : slots.length === 0 ? (
          <p className="text-xs" style={{ color: muted }} data-testid="booking-no-times">
            {t('noTimes')}
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="booking-slots">
            {slots.map((slot) => {
              const active = slot === time;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setTime(slot)}
                  aria-pressed={active}
                  className="rounded-xl border px-2 py-2 text-sm font-bold"
                  style={
                    active
                      ? { backgroundColor: brand, borderColor: brand, color: onBrand }
                      : { backgroundColor: card, borderColor: border, color: fg }
                  }
                >
                  <span dir="ltr">{clock12(slot, locale)}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <label className="block">
          <span className="text-sm font-bold">{t('nameLabel')}</span>
          <input
            name="customer_name"
            required
            maxLength={80}
            autoComplete="name"
            className={field}
            style={{ backgroundColor: card, borderColor: border, color: fg }}
          />
        </label>
        <label className="block">
          <span className="text-sm font-bold">{t('phoneLabel')}</span>
          <input
            name="customer_phone"
            required
            inputMode="tel"
            dir="ltr"
            maxLength={30}
            autoComplete="tel"
            placeholder={phoneExample}
            className={field}
            style={{ backgroundColor: card, borderColor: border, color: fg }}
          />
        </label>
        <label className="block">
          <span className="text-sm font-bold">{t('emailLabel')}</span>
          <input
            name="customer_email"
            type="email"
            inputMode="email"
            dir="ltr"
            maxLength={254}
            autoComplete="email"
            placeholder="name@example.com"
            className={field}
            style={{ backgroundColor: card, borderColor: border, color: fg }}
          />
          <span className="mt-1 block text-[11px]" style={{ color: muted }}>
            {t('emailHint')}
          </span>
        </label>
        <label className="block">
          <span className="text-sm font-bold">{t('noteLabel')}</span>
          <textarea
            name="note"
            rows={2}
            maxLength={300}
            placeholder={t('notePlaceholder')}
            className={field}
            style={{ backgroundColor: card, borderColor: border, color: fg }}
          />
        </label>
      </section>

      <button
        type="submit"
        disabled={pending || !time}
        data-testid="booking-submit"
        className="w-full rounded-xl px-4 py-3 text-sm font-extrabold disabled:opacity-50"
        style={{ backgroundColor: brand, color: onBrand }}
      >
        {pending ? t('sending') : time ? t('submit') : t('pickTime')}
      </button>
    </form>
  );
}
