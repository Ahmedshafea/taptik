import { phoneRule } from './phone';

export type SocialKey = 'instagram' | 'facebook' | 'tiktok' | 'whatsapp';

const BASE: Record<Exclude<SocialKey, 'whatsapp'>, string> = {
  instagram: 'https://instagram.com/',
  facebook: 'https://facebook.com/',
  tiktok: 'https://www.tiktok.com/@',
};

/**
 * A safe https link from what the owner typed: a full link to that network is kept,
 * an account name ("@sabercafe") becomes its page, a WhatsApp number its wa.me chat.
 * Anything else gives no link.
 */
export function socialLink(key: SocialKey, raw: string, country: string | null | undefined): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (key === 'whatsapp') {
    const digits = value.replace(/\D/g, '');
    if (digits.length < 7) return null;
    const dial = phoneRule(country).dial;
    const intl = digits.startsWith('00') ? digits.slice(2) : digits.startsWith('0') ? `${dial}${digits.slice(1)}` : digits.length <= 10 && dial && !digits.startsWith(dial) ? `${dial}${digits}` : digits;
    return `https://wa.me/${intl}`;
  }
  const hosts: Record<string, string[]> = { instagram: ['instagram.com'], facebook: ['facebook.com', 'fb.com', 'fb.me'], tiktok: ['tiktok.com'] };
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const host = url.hostname.replace(/^www\.|^m\./, '');
      return url.protocol === 'https:' && hosts[key].some((allowed) => host === allowed || host.endsWith(`.${allowed}`)) ? url.toString() : null;
    } catch {
      return null;
    }
  }
  const handle = value.replace(/^@/, '').replace(/^(www\.)?(instagram\.com|facebook\.com|tiktok\.com)\/@?/i, '').split(/[/?#]/)[0];
  return /^[A-Za-z0-9._-]{1,60}$/.test(handle) ? `${BASE[key]}${handle}` : null;
}
