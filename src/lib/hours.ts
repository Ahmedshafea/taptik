/**
 * Opening hours for the public menu, worked out in the shop's own time zone.
 * Hours are one daily range "HH:MM"-"HH:MM"; a closing time at or before the
 * opening time means the shop closes after midnight.
 */
/** Open now and until when, or closed and when it opens; `day` (0 Sunday … 6 Saturday) when it opens on another day. */
export type OpenState = { open: boolean; time: string; day?: number } | null;

/** One day of a week of hours: closed all day, or open from-to ("HH:MM"). */
export interface DayHours {
  closed: boolean;
  opensAt: string;
  closesAt: string;
}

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

function weekdayInZone(timeZone: string, now: Date): number {
  try {
    const day = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(now);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(day);
  } catch {
    return now.getUTCDay();
  }
}

/**
 * Open now, for a shop with hours per day of the week (index 0 Sunday … 6 Saturday).
 * Hours that run past midnight belong to the day they started on. Closed: when and
 * on which day it next opens. Null when no day has hours.
 */
export function weekOpenState(week: DayHours[], timeZone: string, now = new Date()): OpenState {
  const span = (day: DayHours | undefined) => {
    if (!day || day.closed) return null;
    // an open day left without times is open all day
    if (!day.opensAt && !day.closesAt) return { start: 0, end: 24 * 60, day: { ...day, opensAt: '00:00' }, allDay: true };
    const start = minutes(day.opensAt);
    const end = minutes(day.closesAt);
    return start === null || end === null || start === end ? null : { start, end, day, allDay: false };
  };
  if (!week.some((day) => span(day))) return null;
  const today = weekdayInZone(timeZone, now);
  const current = nowInZone(timeZone, now);
  const yesterday = span(week[(today + 6) % 7]);
  if (yesterday && yesterday.end < yesterday.start && current < yesterday.end) return { open: true, time: yesterday.day.closesAt };
  const todays = span(week[today]);
  if (todays) {
    const open = todays.end > todays.start ? current >= todays.start && current < todays.end : current >= todays.start;
    if (open) return todays.allDay ? null : { open: true, time: todays.day.closesAt };
    if (current < todays.start) return { open: false, time: todays.day.opensAt };
  }
  for (let ahead = 1; ahead <= 7; ahead++) {
    const next = span(week[(today + ahead) % 7]);
    if (next) return { open: false, time: next.day.opensAt, day: (today + ahead) % 7 };
  }
  return null;
}

/** The hour (0-23) it is now in this time zone. */
export function hourInZone(timeZone: string, now = new Date()): number {
  return Math.floor(nowInZone(timeZone, now) / 60);
}

/** The shop's state now from its menu settings: hours per day when set, else the one daily range. */
export function menuOpenState(menu: { weekHours?: DayHours[] | null; opensAt: string; closesAt: string }, timeZone: string, now = new Date()): OpenState {
  return menu.weekHours ? weekOpenState(menu.weekHours, timeZone, now) : openState(menu.opensAt, menu.closesAt, timeZone, now);
}

/** A day's name (0 Sunday … 6 Saturday) in the menu's language. */
export function weekdayName(day: number, locale: string): string {
  const ar = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  const en = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (locale === 'en' ? en : ar)[day] ?? '';
}
