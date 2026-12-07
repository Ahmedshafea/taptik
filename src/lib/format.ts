const AR_CURRENCY: Record<string, string> = {
  SAR: 'ر.س',
  EGP: 'ج.م',
  AED: 'د.إ',
  KWD: 'د.ك',
  QAR: 'ر.ق',
  USD: '$',
};

/**
 * One money format for the whole app: "84 ر.س" in Arabic and "SAR 84" in
 * English, with decimals only when the amount actually has them.
 */
export function formatMoney(value: number | null | undefined, currency: string, locale: string = 'ar') {
  const n = Number(value ?? 0);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
  if (locale.startsWith('ar')) {
    const symbol = AR_CURRENCY[currency.toUpperCase()] ?? currency;
    return `${formatted} ${symbol}`;
  }
  return `${currency} ${formatted}`;
}

export function formatNumber(value: number | null | undefined) {
  return new Intl.NumberFormat('en-US').format(Number(value ?? 0));
}

export function formatDate(value: string | null | undefined, locale: string, timeZone?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

export function formatDateTime(value: string | null | undefined, locale: string, timeZone?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

/** Only the last 4 characters ever leave the server for a secret value. */
export function maskSecret(value: string | null | undefined) {
  if (!value) return null;
  if (value.length <= 4) return '••••';
  return `••••••••${value.slice(-4)}`;
}
