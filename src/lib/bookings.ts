/**
 * Table booking rules: which times a shop offers on a day, and which of those
 * still have room for a party.
 *
 * Kept apart from the SQL so the slot maths can be read on its own: the public
 * form, the server action that saves a booking and the dashboard all ask these
 * functions the same question, so the times a guest sees and the times the
 * server accepts can never disagree.
 *
 * Times are the shop's wall clock ("HH:MM") on the shop's own day ("YYYY-MM-DD"),
 * which is what the merchant sees on the wall, not the server's UTC.
 */

export const BOOKING_STATUSES = ['pending', 'confirmed', 'seated', 'cancelled', 'no_show'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** A booking in one of these states still holds its seats. */
export const HOLDING_STATUSES: BookingStatus[] = ['pending', 'confirmed', 'seated'];

/** One booking already in the day, in the shape the availability maths needs. */
export type BookingLoad = { time: string; party: number; duration: number; status: string };

/** Used when the shop has not set its opening hours. */
export const DEFAULT_OPENING = { opensAt: '12:00', closesAt: '23:00' };

/** How many live bookings one phone number may hold on one day. */
export const MAX_BOOKINGS_PER_PHONE = 3;

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// no 0/O/1/I/L: a code the guest reads out over the phone has to be unambiguous
const REFERENCE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function isClock(value: unknown): value is string {
  return typeof value === 'string' && CLOCK.test(value);
}

export function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function minutesOf(clock: string): number | null {
  const match = CLOCK.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Minutes back to "HH:MM", wrapping past midnight. */
export function clockOf(total: number): string {
  const minutes = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Moves a day key by whole days without ever drifting through a time zone. */
export function shiftDay(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Today's day key and minutes-since-midnight on the shop's own clock. */
export function shopNow(timeZone: string, now = new Date()): { day: string; minutes: number } {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(hour) * 60 + Number(parts.minute),
  };
}

/**
 * Every time the shop could seat a party that day: one every `slotMinutes`,
 * from opening until the last turn that still ends by closing time. A closing
 * time at or before the opening time means the shop closes after midnight.
 */
export function slotsForDay(input: {
  opensAt: string;
  closesAt: string;
  slotMinutes: number;
  turnMinutes: number;
}): string[] {
  const open = minutesOf(input.opensAt) ?? minutesOf(DEFAULT_OPENING.opensAt)!;
  let close = minutesOf(input.closesAt) ?? minutesOf(DEFAULT_OPENING.closesAt)!;
  if (close <= open) close += 1440;
  const step = Math.max(5, Math.round(input.slotMinutes));
  const turn = Math.max(step, Math.round(input.turnMinutes));
  const last = close - turn;
  const slots: string[] = [];
  for (let at = open; at <= last; at += step) slots.push(clockOf(at));
  return slots;
}

/** A clock on the shop's day as absolute minutes, so a 01:00 booking sorts after 23:00. */
function absolute(clock: string, opensAt: number): number {
  const minutes = minutesOf(clock) ?? 0;
  return minutes < opensAt ? minutes + 1440 : minutes;
}

/**
 * The slots a party can still take: the party must fit in the seats left free
 * during its whole turn, so a booking at 20:00 blocks the 20:30 and 21:00 starts
 * as well. A slot where it does not fit is dropped, never shown and refused.
 */
export function freeSlots(input: {
  slots: string[];
  load: BookingLoad[];
  capacity: number;
  turnMinutes: number;
  party: number;
  opensAt: string;
  /** Earliest absolute start still allowed (now + notice, for today only). */
  notBeforeMinutes: number | null;
}): string[] {
  const open = minutesOf(input.opensAt) ?? 0;
  const turn = Math.max(5, Math.round(input.turnMinutes));
  const capacity = Math.max(1, Math.round(input.capacity));
  const holding = input.load.filter((entry) => HOLDING_STATUSES.includes(entry.status as BookingStatus));

  return input.slots.filter((slot) => {
    const start = absolute(slot, open);
    if (input.notBeforeMinutes !== null && start < input.notBeforeMinutes) return false;
    const end = start + turn;
    let taken = 0;
    for (const booking of holding) {
      const from = absolute(booking.time, open);
      const to = from + Math.max(5, Math.round(booking.duration || turn));
      // two turns that touch (one ends exactly when the next starts) do not overlap
      if (from < end && start < to) taken += Math.max(1, Math.round(booking.party));
    }
    return taken + input.party <= capacity;
  });
}

/** The short code the guest reads out and the shop searches by, e.g. "K7QM4P". */
export function bookingReference(random: (size: number) => Uint8Array): string {
  const bytes = random(6);
  let out = '';
  for (const byte of bytes) out += REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length];
  return out;
}
