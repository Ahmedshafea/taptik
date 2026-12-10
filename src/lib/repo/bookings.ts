import { randomBytes } from 'node:crypto';
import { all, mutate, newId, one, run, selectAll, selectOne, withTransaction } from '../db';
import type { Booking, BookingStatus } from '../types';
import { decodeSlug } from '../slug';
import { isValidPhone } from '../phone';
import { isValidEmail, normalizeEmail } from '../security';
import { BOOKING_STATUSES, bookingReference, DEFAULT_OPENING, freeSlots, isClock, isDayKey, MAX_BOOKINGS_PER_PHONE, shopNow, shiftDay, slotsForDay, type BookingLoad } from '../bookings';
import { getAppSettings } from './alerts';
import { RepoError, ts } from './core';
import { normalizePhone } from './join';
import { getMerchant } from './merchants';

/* ---------------------------------------------------------------- bookings */

export function mapBooking(row: Record<string, unknown>): Booking {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    branch_id: String(row.branch_id),
    branch_name: row.branch_name === undefined || row.branch_name === null ? undefined : String(row.branch_name),
    reference: String(row.reference),
    booking_date: String(row.booking_date),
    booking_time: String(row.booking_time),
    party_size: Number(row.party_size),
    duration_min: Number(row.duration_min),
    customer_name: String(row.customer_name),
    customer_phone: String(row.customer_phone),
    customer_email: row.customer_email === undefined || row.customer_email === null ? null : String(row.customer_email),
    note: (row.note as string) ?? null,
    status: String(row.status) as BookingStatus,
    table_label: (row.table_label as string) ?? null,
    source: String(row.source ?? 'public'),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    status_at: (row.status_at as string) ?? null,
    email_sent_at: row.email_sent_at === undefined || row.email_sent_at === null ? null : String(row.email_sent_at),
    email_error: row.email_error === undefined || row.email_error === null ? null : String(row.email_error),
  };
}

export interface NewBookingInput {
  branch_id: string;
  booking_date: string;
  booking_time: string;
  party_size: number;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  note: string | null;
}

/** The bookings already in one branch's day, in the shape the slot maths needs. */
export async function bookingLoad(merchantId: string, branchId: string, day: string): Promise<BookingLoad[]> {
  const rows = await all<Record<string, unknown>>(
    `select booking_time, party_size, duration_min, status from bookings
      where merchant_id = ? and branch_id = ? and booking_date = ? and status in ('pending', 'confirmed', 'seated')`,
    [merchantId, branchId, day]
  );
  return rows.map((row) => ({
    time: String(row.booking_time),
    party: Number(row.party_size),
    duration: Number(row.duration_min),
    status: String(row.status),
  }));
}

/**
 * The shop's booking rules: the opening hours the slots come from, and the
 * slots themselves for the shop's slot length and turn.
 */
export async function bookingRules(merchantId: string) {
  const settings = await getAppSettings(merchantId);
  const opensAt = isClock(settings.menu.opensAt) ? settings.menu.opensAt : DEFAULT_OPENING.opensAt;
  const closesAt = isClock(settings.menu.closesAt) ? settings.menu.closesAt : DEFAULT_OPENING.closesAt;
  return {
    settings,
    opensAt,
    closesAt,
    slots: slotsForDay({
      opensAt,
      closesAt,
      slotMinutes: settings.bookings.slotMinutes,
      turnMinutes: settings.bookings.turnMinutes,
    }),
  };
}

/**
 * Books a table. Everything the guest typed is checked here as well as in the
 * form: the day and the time have to be ones the shop still offers, the party
 * has to fit in the seats left, and one number cannot fill the room.
 */
export async function createBooking(
  merchantId: string,
  input: NewBookingInput
): Promise<{ id: string; reference: string; token: string; status: BookingStatus }> {
  const merchant = await getMerchant(merchantId);
  if (!merchant) throw new RepoError('bookings.shopMissing');
  const branch = await one<{ id: string }>('select id from branches where id = ? and merchant_id = ? and is_active = 1', [
    input.branch_id,
    merchantId,
  ]);
  if (!branch) throw new RepoError('bookings.branchMissing');

  const { settings, opensAt, slots } = await bookingRules(merchantId);
  const rules = settings.bookings;
  if (!rules.enabled) throw new RepoError('bookings.off');

  // the shop's own clock decides which days and times are still open
  const now = shopNow(merchant.timezone);
  if (!isDayKey(input.booking_date) || !isClock(input.booking_time)) throw new RepoError('bookings.slotFull');
  if (!slots.includes(input.booking_time)) throw new RepoError('bookings.slotFull');
  if (input.booking_date < now.day || input.booking_date > shiftDay(now.day, rules.daysAhead)) {
    throw new RepoError('bookings.slotFull');
  }

  const party = Math.round(Number(input.party_size) || 0);
  if (party < 1) throw new RepoError('bookings.partyRequired');
  if (party > rules.partyMax) throw new RepoError('bookings.partyTooBig');

  const name = input.customer_name.trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw new RepoError('bookings.nameRequired');
  const phone = normalizePhone(input.customer_phone);
  if (!isValidPhone(merchant.country, phone)) throw new RepoError('bookings.phoneRequired');
  // optional: when the guest gives an address the confirmation goes to it, and
  // when they do not the booking goes through exactly the same
  const email = normalizeEmail(input.customer_email);
  if (email && !isValidEmail(email)) throw new RepoError('bookings.emailInvalid');

  const notBefore = input.booking_date === now.day ? now.minutes + rules.leadMinutes : null;
  const initialStatus: BookingStatus = rules.confirmMode === 'manual' ? 'pending' : 'confirmed';
  const token = randomBytes(16).toString('hex');
  const time = ts();
  const note = (input.note ?? '').trim().slice(0, 300) || null;

  // One transaction, with an advisory lock per branch and day: two guests
  // reaching for the last seats of the same slot take their turn, so the
  // capacity check cannot be beaten by a second request arriving mid-check.
  return withTransaction(async (tx) => {
    await mutate(tx, 'select pg_advisory_xact_lock(hashtext(?::text))', [
      `booking:${input.branch_id}:${input.booking_date}`,
    ]);

    const rows = await selectAll<Record<string, unknown>>(
      tx,
      `select booking_time, party_size, duration_min, status from bookings
        where merchant_id = ? and branch_id = ? and booking_date = ? and status in ('pending', 'confirmed', 'seated')`,
      [merchantId, input.branch_id, input.booking_date]
    );
    const load = rows.map((row) => ({
      time: String(row.booking_time),
      party: Number(row.party_size),
      duration: Number(row.duration_min),
      status: String(row.status),
    }));
    const open = freeSlots({
      slots,
      load,
      capacity: rules.capacity,
      turnMinutes: rules.turnMinutes,
      party,
      opensAt,
      notBeforeMinutes: notBefore,
    });
    if (!open.includes(input.booking_time)) throw new RepoError('bookings.slotFull');

    const mine = await selectOne<{ n: number }>(
      tx,
      `select count(*) as n from bookings
        where merchant_id = ? and customer_phone = ? and booking_date = ? and status in ('pending', 'confirmed', 'seated')`,
      [merchantId, phone, input.booking_date]
    );
    if (Number(mine?.n ?? 0) >= MAX_BOOKINGS_PER_PHONE) throw new RepoError('bookings.tooManyForPhone');

    // a short code the guest can read out; it is unique inside the shop
    let reference = bookingReference((size) => randomBytes(size));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const taken = await selectOne(tx, 'select id from bookings where merchant_id = ? and reference = ?', [
        merchantId,
        reference,
      ]);
      if (!taken) break;
      reference = bookingReference((size) => randomBytes(size));
    }

    const id = newId();
    await mutate(
      tx,
      `insert into bookings (id, merchant_id, branch_id, reference, token, booking_date, booking_time, party_size,
                             duration_min, customer_name, customer_phone, customer_email, note, status, source,
                             created_at, updated_at, status_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', ?, ?, ?)`,
      [
        id,
        merchantId,
        input.branch_id,
        reference,
        token,
        input.booking_date,
        input.booking_time,
        party,
        rules.turnMinutes,
        name,
        phone,
        email || null,
        note,
        initialStatus,
        time,
        time,
        time,
      ]
    );
    return { id, reference, token, status: initialStatus };
  });
}

/** One day of bookings for the dashboard; a cashier only ever sees their branch. */
export async function listBookingsForDay(merchantId: string, day: string, branchId?: string | null): Promise<Booking[]> {
  const rows = await all<Record<string, unknown>>(
    `select b.*, br.name as branch_name
       from bookings b join branches br on br.id = b.branch_id
      where b.merchant_id = ? and b.booking_date = ? ${branchId ? 'and b.branch_id = ?' : ''}
      order by b.booking_time asc, b.created_at asc`,
    branchId ? [merchantId, day, branchId] : [merchantId, day]
  );
  return rows.map(mapBooking);
}

/**
 * The guest's own booking. The page is opened with the token from the
 * confirmation link, so nobody can walk through other people's bookings by
 * changing a number in the address.
 */
export async function getPublicBooking(rawSlug: string, token: string): Promise<Booking | null> {
  const slug = decodeSlug(rawSlug);
  if (!slug || !/^[a-f0-9]{32}$/i.test(token)) return null;
  const row = await one<Record<string, unknown>>(
    `select b.*, br.name as branch_name
       from bookings b
       join branches br on br.id = b.branch_id
      where br.menu_slug = ? and br.is_active = 1 and b.token = ?`,
    [slug, token]
  );
  return row ? mapBooking(row) : null;
}

/** Moves a booking along the shop's own list. Cashiers are pinned to their branch. */
export async function setBookingStatus(
  merchantId: string,
  id: string,
  status: BookingStatus,
  branchScope?: string | null
): Promise<void> {
  if (!BOOKING_STATUSES.includes(status)) return;
  const time = ts();
  await run(
    `update bookings set status = ?, status_at = ?, updated_at = ?
      where id = ? and merchant_id = ? ${branchScope ? 'and branch_id = ?' : ''}`,
    branchScope ? [status, time, time, id, merchantId, branchScope] : [status, time, time, id, merchantId]
  );
}

/**
 * What became of the guest's confirmation email. Written after the booking is
 * already saved, so a mail failure leaves a note on the row and nothing else.
 */
export async function markBookingEmail(
  merchantId: string,
  id: string,
  sent: boolean,
  error?: string | null
): Promise<void> {
  if (sent) {
    await run('update bookings set email_sent_at = ?, email_error = null where id = ? and merchant_id = ?', [
      ts(),
      id,
      merchantId,
    ]);
    return;
  }
  await run('update bookings set email_error = ? where id = ? and merchant_id = ?', [
    (error ?? 'failed').slice(0, 300),
    id,
    merchantId,
  ]);
}
