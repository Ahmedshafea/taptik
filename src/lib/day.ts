/**
 * The start of "today" in the merchant's own time zone, as a UTC instant.
 * Alerts are grouped by day, and the day should be the shop's day, not the
 * server's.
 */
export function zonedDayStart(timeZone: string, now = new Date()): { startIso: string; key: string } {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }

  const hour = parts.hour === '24' ? '00' : parts.hour;
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(hour),
    Number(parts.minute),
    Number(parts.second)
  );
  const offsetMs = asUtc - now.getTime();
  const midnight = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) - offsetMs;

  return {
    startIso: new Date(midnight).toISOString(),
    key: `${parts.year}-${parts.month}-${parts.day}`,
  };
}
