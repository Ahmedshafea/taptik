/**
 * Pure slug text helpers with no Node-only imports, so client components can
 * clean a slug as the owner types it. Server code keeps importing them from
 * '@/lib/slug', which re-exports this module.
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

/**
 * What the field shows while the owner is still typing: the same allowed set, but a
 * dash at either end is left alone, because stripping it on every keystroke would
 * eat the hyphen the moment he types one.
 */
export function tidyMenuSlugInput(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-');
}

export function isMenuSlug(value: string): boolean {
  return MENU_SLUG_PATTERN.test(value) && !value.includes('--');
}

/** True when a slug has characters outside the English menu-link set (old Arabic slugs). */
export function isLegacySlug(value: string | null | undefined): boolean {
  return Boolean(value) && !/^[a-z0-9-]+$/.test(value as string);
}
