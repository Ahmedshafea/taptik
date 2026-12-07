/**
 * The shop's own clock. A merchant's timezone comes from the country chosen at signup, can be
 * changed in settings, and is what the CSV, the dashboard day boundaries and the daily digest
 * all use, so a 23:30 operation in Cairo is that day's operation everywhere.
 */
const BY_COUNTRY: Record<string, string> = {
  EG: 'Africa/Cairo',
  SA: 'Asia/Riyadh',
  AE: 'Asia/Dubai',
  KW: 'Asia/Kuwait',
  QA: 'Asia/Qatar',
  BH: 'Asia/Bahrain',
  OM: 'Asia/Muscat',
  JO: 'Asia/Amman',
  IQ: 'Asia/Baghdad',
  MA: 'Africa/Casablanca',
  DZ: 'Africa/Algiers',
  TN: 'Africa/Tunis',
  LY: 'Africa/Tripoli',
  SD: 'Africa/Khartoum',
  TR: 'Europe/Istanbul',
  US: 'America/New_York',
  GB: 'Europe/London',
  EU: 'Europe/Berlin',
};

export const TIME_ZONES: string[] = Array.from(new Set([...Object.values(BY_COUNTRY), 'UTC'])).sort();

export function timeZoneForCountry(country: string | null | undefined): string {
  return BY_COUNTRY[(country ?? '').toUpperCase()] ?? 'UTC';
}

export function isValidTimeZone(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Never returns an unusable zone: a bad stored value falls back to the country's zone. */
export function merchantTimeZone(merchant: { timezone?: string | null; country?: string | null } | null | undefined) {
  if (merchant && isValidTimeZone(merchant.timezone)) return merchant.timezone as string;
  return timeZoneForCountry(merchant?.country ?? null);
}


const CITY_AR: Record<string, string> = {
  'Asia/Riyadh': 'الرياض',
  'Asia/Jeddah': 'جدة',
  'Asia/Mecca': 'مكة',
  'Asia/Dubai': 'دبي',
  'Asia/Abu_Dhabi': 'أبوظبي',
  'Asia/Kuwait': 'الكويت',
  'Asia/Qatar': 'الدوحة',
  'Asia/Bahrain': 'المنامة',
  'Asia/Muscat': 'مسقط',
  'Asia/Amman': 'عمّان',
  'Asia/Baghdad': 'بغداد',
  'Asia/Beirut': 'بيروت',
  'Africa/Cairo': 'القاهرة',
  'Africa/Casablanca': 'الدار البيضاء',
  'Africa/Algiers': 'الجزائر',
  'Africa/Tunis': 'تونس',
  'Africa/Tripoli': 'طرابلس',
  'Africa/Khartoum': 'الخرطوم',
  'Europe/London': 'لندن',
  'Europe/Paris': 'باريس',
  'UTC': 'UTC',
};

/** A timezone a shop owner can read: «الرياض (GMT+3)» instead of «Asia/Riyadh». */
export function timezoneLabel(timeZone: string, locale = 'ar'): string {
  const city =
    locale.startsWith('ar') && CITY_AR[timeZone]
      ? CITY_AR[timeZone]
      : (timeZone.split('/')[1] ?? timeZone).replace(/_/g, ' ');
  let offset = '';
  try {
    offset =
      new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
        .formatToParts(new Date())
        .find((part) => part.type === 'timeZoneName')?.value ?? '';
  } catch {
    offset = '';
  }
  return offset ? `${city} (${offset})` : city;
}
