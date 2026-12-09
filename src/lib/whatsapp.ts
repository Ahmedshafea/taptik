/**
 * A phone number in the international form wa.me links need: digits only, with
 * the country code and no leading zero or "+". A local Egyptian number
 * (01xxxxxxxxx) gets 20 in front; "00" in front is the same as "+".
 * Returns '' when nothing usable is left.
 */
export function whatsappNumber(raw: string | null | undefined, defaultCountryCode = '20'): string {
  let digits = String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = defaultCountryCode + digits.slice(1);
  return /^\d{8,15}$/.test(digits) ? digits : '';
}
