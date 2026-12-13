/**
 * Opening hours for the public menu, worked out in the shop's own time zone.
 * Hours are one daily range "HH:MM"-"HH:MM"; a closing time at or before the
 * opening time means the shop closes after midnight.
 */
export type OpenState = { open: boolean; time: string } | null;

function minutes(clock: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function nowInZone(timeZone: string, now: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0);
    const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
    return hour * 60 + minute;
  } catch {
    return now.getUTCHours() * 60 + now.getUTCMinutes();
  }
}

/** "16:30" -> "4:30 م" (Arabic) or "4:30 PM". */
export function clock12(clock: string, locale: string): string {
  const total = minutes(clock);
  if (total === null) return clock;
  const hour = Math.floor(total / 60);
  const minute = String(total % 60).padStart(2, '0');
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const pm = hour >= 12;
  return locale === 'en' ? `${h12}:${minute} ${pm ? 'PM' : 'AM'}` : `${h12}:${minute} ${pm ? 'م' : 'ص'}`;
}

/** Open now and until when, or closed and when it opens; null when hours are not set. */
export function openState(opensAt: string, closesAt: string, timeZone: string, now = new Date()): OpenState {
  const start = minutes(opensAt);
  const end = minutes(closesAt);
  if (start === null || end === null || start === end) return null;
  const current = nowInZone(timeZone, now);
  const open = end > start ? current >= start && current < end : current >= start || current < end;
  return open ? { open: true, time: closesAt } : { open: false, time: opensAt };
}

/** The hour (0-23) it is now in this time zone. */
export function hourInZone(timeZone: string, now = new Date()): number {
  return Math.floor(nowInZone(timeZone, now) / 60);
}
