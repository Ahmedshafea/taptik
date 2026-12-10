'use server';

import { redirect } from 'next/navigation';
import { bookingLoad, createBooking, getAppSettings, getPublicMenu, markBookingEmail, RepoError } from '@/lib/repo';
import { limitPublic } from '@/lib/guard';
import { hit } from '@/lib/rate-limit';
import { publicAppUrl } from '@/lib/app-url';
import { sendBookingConfirmation } from '@/lib/email';
import { normalizeEmail } from '@/lib/security';
import { getEntitlement } from '@/lib/billing/entitlements';
import { DEFAULT_OPENING, freeSlots, isClock, isDayKey, shopNow, shiftDay, slotsForDay } from '@/lib/bookings';

export type SlotsState = { slots: string[]; error?: string | null };
export type BookingState = { error?: string | null };

/** The slots of a day, from the shop's own settings. Shared by the page and the form. */
async function slotsFor(merchantId: string, branchId: string, day: string, party: number) {
  const settings = await getAppSettings(merchantId);
  const rules = settings.bookings;
  const opensAt = isClock(settings.menu.opensAt) ? settings.menu.opensAt : DEFAULT_OPENING.opensAt;
  const closesAt = isClock(settings.menu.closesAt) ? settings.menu.closesAt : DEFAULT_OPENING.closesAt;
  const slots = slotsForDay({ opensAt, closesAt, slotMinutes: rules.slotMinutes, turnMinutes: rules.turnMinutes });
  const load = await bookingLoad(merchantId, branchId, day);
  return { rules, slots, load, opensAt };
}

/**
 * Public: the times a party can still take on one day. Read only, and throttled
 * the same way the order flow is, so the page cannot be used to scrape a shop's
 * day minute by minute.
 */
export async function loadSlotsAction(slug: string, day: string, party: number): Promise<SlotsState> {
  const allowed = await limitPublic('booking-slots', { windowMs: 60_000, max: 40, dayMax: 900 }, slug.slice(0, 80));
  if (!allowed.ok) return { slots: [], error: 'rateLimited' };

  const menu = await getPublicMenu(slug);
  if (!menu) return { slots: [], error: 'shopMissing' };
  const { rules, slots, load, opensAt } = await slotsFor(menu.merchant.id, menu.branch.id, isDayKey(day) ? day : '', 1);
  if (!rules.enabled) return { slots: [], error: 'off' };

  const now = shopNow(menu.merchant.timezone);
  if (!isDayKey(day) || day < now.day || day > shiftDay(now.day, rules.daysAhead)) return { slots: [] };
  const size = Math.min(rules.partyMax, Math.max(1, Math.round(Number(party) || 1)));

  return {
    slots: freeSlots({
      slots,
      load,
      capacity: rules.capacity,
      turnMinutes: rules.turnMinutes,
      party: size,
      opensAt,
      notBeforeMinutes: day === now.day ? now.minutes + rules.leadMinutes : null,
    }),
  };
}

/**
 * The confirmation email, after the booking is already saved. Best effort by
 * design: a rate limit, a missing key or a mail service having a bad day is
 * written onto the booking row and logged, and the guest still has a booking.
 */
async function confirmByEmail(params: {
  merchantId: string;
  bookingId: string;
  reference: string;
  email: string;
  shopName: string;
  branchName: string;
  day: string;
  time: string;
  partySize: number;
  status: string;
  note: string | null;
  url: string;
}): Promise<void> {
  try {
    // one address cannot be mailed over and over, one shop cannot send more than
    // its day plausibly needs, and the whole platform has a ceiling, since anyone
    // can type any address into the public form. The daily ceiling leaves most of
    // Gmail's ~500 a day for sign-in, password and receipt emails.
    const perAddress = await hit('booking-email', params.email, { windowMs: 60_000, max: 2, dayMax: 3 });
    const perShop = perAddress.ok ? await hit('booking-email-shop', params.merchantId, { windowMs: 3_600_000, max: 40, dayMax: 150 }) : perAddress;
    const gate = perShop.ok ? await hit('booking-email-all', 'platform', { windowMs: 3_600_000, max: 30, dayMax: 150 }) : perShop;
    if (!gate.ok) {
      await markBookingEmail(params.merchantId, params.bookingId, false, 'rate_limited');
      return;
    }
    const result = await sendBookingConfirmation({
      to: params.email,
      shopName: params.shopName,
      branchName: params.branchName,
      reference: params.reference,
      day: params.day,
      time: params.time,
      partySize: params.partySize,
      status: params.status,
      note: params.note,
      url: params.url,
    });
    const detail = result.sent ? null : `${result.reason}${result.detail ? `: ${result.detail}` : ''}`;
    await markBookingEmail(params.merchantId, params.bookingId, result.sent, detail);
    if (!result.sent) {
      console.error(`[bookings] confirmation email for ${params.reference} not sent (${detail})`);
    }
  } catch (error) {
    console.error(`[bookings] confirmation email for ${params.reference} threw`, error);
    await markBookingEmail(params.merchantId, params.bookingId, false, 'exception').catch((error) =>
      console.warn('[booking] could not record the email result', (error as Error).message)
    );
  }
}

/**
 * Public: a guest books a table. The menu slug decides the shop and the branch;
 * every value is checked again in createBooking, so a crafted request cannot
 * book a day the shop does not offer, a party that does not fit, or a slot that
 * is already full.
 */
export async function placeBookingAction(_prev: BookingState, formData: FormData): Promise<BookingState> {
  const slug = String(formData.get('slug') ?? '');
  const allowed = await limitPublic('booking', { windowMs: 60_000, max: 5, dayMax: 60 }, slug);
  if (!allowed.ok) return { error: 'rateLimited' };

  const menu = await getPublicMenu(slug);
  if (!menu) return { error: 'shopMissing' };
  // a ceiling per branch and day, so many devices cannot fill a shop's day with made-up bookings
  const branchGate = await hit('booking-branch', menu.branch.id, { windowMs: 3_600_000, max: 40, dayMax: 120 });
  if (!branchGate.ok) return { error: 'rateLimited' };

  const settings = await getAppSettings(menu.merchant.id);
  // the switch in settings is enforced here too, not only by hiding the form
  if (!settings.bookings.enabled) return { error: 'off' };
  const plan = await getEntitlement(menu.merchant.id);
  if (!plan.features.includes('orders')) return { error: 'off' };

  const day = String(formData.get('booking_date') ?? '');
  const time = String(formData.get('booking_time') ?? '');
  const party = Number(formData.get('party_size') ?? 0);
  const name = String(formData.get('customer_name') ?? '');
  const phone = String(formData.get('customer_phone') ?? '');
  const email = normalizeEmail(String(formData.get('customer_email') ?? ''));
  const note = String(formData.get('note') ?? '');

  try {
    const created = await createBooking(menu.merchant.id, {
      branch_id: menu.branch.id,
      booking_date: day,
      booking_time: time,
      party_size: party,
      customer_name: name,
      customer_phone: phone,
      customer_email: email,
      note,
    });

    // saved. the mail below is only for a guest who left an address, and it can
    // fail without taking the booking with it
    if (email) {
      await confirmByEmail({
      merchantId: menu.merchant.id,
      bookingId: created.id,
      reference: created.reference,
      email,
      shopName: menu.merchant.name,
      branchName: menu.branch.name,
      day,
      time,
      partySize: party,
      status: created.status,
      note: note.trim() || null,
        url: `${publicAppUrl()}/m/${encodeURIComponent(slug)}/booking/${created.token}`,
      });
    }

    redirect(`/m/${encodeURIComponent(slug)}/booking/${created.token}`);
  } catch (error) {
    if (error instanceof RepoError) return { error: error.code.replace(/^bookings\./, '') };
    throw error;
  }
}
