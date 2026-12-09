import { randomBytes } from 'node:crypto';

import { slugify } from './slug-text';

export { MENU_SLUG_PATTERN, cleanMenuSlug, isLegacySlug, isMenuSlug, slugify, tidyMenuSlugInput } from './slug-text';

/**
 * Program slugs are stored RAW (decoded), e.g. "كارت-القهوة-66086a", and are encoded exactly
 * once when a URL is built. Anything that reads a slug from a route or a form decodes it once
 * with decodeSlug before using it, so the join page, the QR, the posters and the wallet links
 * all agree on what the slug is.
 */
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

