/**
 * Phone examples and validation come from one table, so the placeholder a merchant sees and the
 * number the form accepts can never disagree. Countries the app lists but has no rule for fall
 * back to 7-15 digits, which is the widest thing that is still a phone number.
 */
export interface PhoneRule {
  dial: string;
  example: string;
  pattern: RegExp;
}

const RULES: Record<string, PhoneRule> = {
  EG: { dial: '20', example: '01xxxxxxxxx', pattern: /^01[0125]\d{8}$/ },
  SA: { dial: '966', example: '05xxxxxxxx', pattern: /^05\d{8}$/ },
  AE: { dial: '971', example: '05xxxxxxxx', pattern: /^05\d{8}$/ },
  KW: { dial: '965', example: 'xxxxxxxx', pattern: /^[569]\d{7}$/ },
  QA: { dial: '974', example: 'xxxxxxxx', pattern: /^[3567]\d{7}$/ },
  BH: { dial: '973', example: 'xxxxxxxx', pattern: /^[36]\d{7}$/ },
  OM: { dial: '968', example: 'xxxxxxxx', pattern: /^[79]\d{7}$/ },
  JO: { dial: '962', example: '07xxxxxxxx', pattern: /^07[789]\d{7}$/ },
  IQ: { dial: '964', example: '07xxxxxxxxx', pattern: /^07\d{9}$/ },
  MA: { dial: '212', example: '06xxxxxxxx', pattern: /^0[5-7]\d{8}$/ },
  DZ: { dial: '213', example: '05xxxxxxxx', pattern: /^0[5-7]\d{8}$/ },
  TN: { dial: '216', example: 'xxxxxxxx', pattern: /^[2459]\d{7}$/ },
  LY: { dial: '218', example: '09xxxxxxxx', pattern: /^0[89]\d{8}$/ },
  SD: { dial: '249', example: '09xxxxxxxx', pattern: /^0[19]\d{8}$/ },
  TR: { dial: '90', example: '05xxxxxxxxx', pattern: /^05\d{9}$/ },
  US: { dial: '1', example: 'xxxxxxxxxx', pattern: /^\d{10}$/ },
  GB: { dial: '44', example: '07xxxxxxxxx', pattern: /^07\d{9}$/ },
  EU: { dial: '', example: 'xxxxxxxxxxx', pattern: /^\d{7,15}$/ },
};

const FALLBACK: PhoneRule = { dial: '', example: 'xxxxxxxxx', pattern: /^\d{7,15}$/ };

export function phoneRule(country: string | null | undefined): PhoneRule {
  return RULES[(country ?? '').toUpperCase()] ?? FALLBACK;
}

export function phonePlaceholder(country: string | null | undefined): string {
  return phoneRule(country).example;
}

/** Digits only, Arabic-Indic digits folded to Western ones. */
export function phoneDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[^\d]/g, '');
}

/**
 * True when the number fits the country's own shape. A number written with the country code
 * (20 1012345678 or +20...) is accepted too: the dial code is dropped before the check.
 */
export function isValidPhone(country: string | null | undefined, input: string): boolean {
  const rule = phoneRule(country);
  const digits = phoneDigits(input);
  if (!digits) return false;
  if (rule.dial && digits.startsWith(rule.dial) && !rule.pattern.test(digits)) {
    const local = digits.slice(rule.dial.length);
    // +20 1012345678: written with the country code, the local leading 0 is dropped
    if (rule.pattern.test(local) || rule.pattern.test(`0${local}`)) return true;
  }
  if (digits.startsWith('00') && rule.dial) {
    const local = digits.slice(2 + rule.dial.length);
    return rule.pattern.test(local) || rule.pattern.test(`0${local}`);
  }
  return rule.pattern.test(digits);
}

/**
 * The same number however it was typed, as the shop's own local form: the key
 * orders and loyalty customers are matched on. Mirrors public.phone_key() in
 * db/postgres/0033, which keeps the stored copies.
 */
export function phoneKey(country: string | null | undefined, input: string | null | undefined): string | null {
  const digits = phoneDigits(input ?? '');
  if (!digits) return null;
  const rule = phoneRule(country);
  if (rule.dial && digits.startsWith(rule.dial) && !rule.pattern.test(digits)) {
    const local = digits.slice(rule.dial.length);
    if (rule.pattern.test(local)) return local;
    if (rule.pattern.test(`0${local}`)) return `0${local}`;
  }
  return digits;
}
