import { randomBytes } from 'node:crypto';

/**
 * Program slugs are stored RAW (decoded), e.g. "كارت-القهوة-66086a", and are encoded exactly
 * once when a URL is built. Anything that reads a slug from a route or a form decodes it once
 * with decodeSlug before using it, so the join page, the QR, the posters and the wallet links
 * all agree on what the slug is.
 */
export function slugify(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9\u0600-\u06FF-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || 'program';
}

/** Never empty: a name with no usable characters still gets "program-<hex>". */
export function makeSlug(name: string): string {
  return `${slugify(name)}-${randomBytes(3).toString('hex')}`;
}

/** A route param or form value arrives percent-encoded; decode it once, tolerating a stray %. */
export function decodeSlug(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value;
  }
}

/** The one place that builds a join path. */
export function joinPath(slug: string | null | undefined): string {
  const value = (slug ?? '').trim();
  return value ? `/join/${encodeURIComponent(value)}` : '/join';
}

/**
 * The menu link the owner picks, e.g. "saber-cafe" in /m/saber-cafe: English
 * letters, digits and dashes only, 3-40 characters, so the link reads well
 * when it is printed on a QR card or shared.
 */
export const MENU_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

/** Lower-cases and turns spaces/underscores into dashes; anything else not allowed is dropped. */
export function cleanMenuSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function isMenuSlug(value: string): boolean {
  return MENU_SLUG_PATTERN.test(value) && !value.includes('--');
}

/** True when a slug has characters outside the English menu-link set (old Arabic slugs). */
export function isLegacySlug(value: string | null | undefined): boolean {
  return Boolean(value) && !/^[a-z0-9-]+$/.test(value as string);
}
