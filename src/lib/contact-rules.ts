/**
 * Pure rules for the contact details, kept free of imports so they can be
 * checked on their own. The admin form refuses what these refuse, and the
 * pages fall back to the defaults when a stored value does not pass.
 */

/** A local Egyptian mobile in 01x form, or null when the input is not one. */
export function normalisePhone(raw: string): string | null {
  let digits = (raw ?? '').replace(/[\s\-()]/g, '');
  if (!digits) return null;
  if (digits.startsWith('+20')) digits = `0${digits.slice(3)}`;
  else if (digits.startsWith('0020')) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith('20') && digits.length === 12) digits = `0${digits.slice(2)}`;
  if (!/^01[0125]\d{8}$/.test(digits)) return null;
  return digits;
}

/** A plausible email address, lower-cased, or null. */
export function normaliseEmail(raw: string): string | null {
  const value = (raw ?? '').trim();
  if (!value || value.length > 160) return null;
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value)) return null;
  return value.toLowerCase();
}
