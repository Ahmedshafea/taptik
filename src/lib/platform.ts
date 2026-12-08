/**
 * The platform owner's admin-only account belongs to a placeholder merchant with
 * this slug (signup slugs always end in a random suffix, so none can collide).
 * That account sees only the admin console: no menu, orders or billing.
 */
export const PLATFORM_CONSOLE_SLUG = 'platform-console';

export function isPlatformConsole(merchant: { slug?: string | null } | null | undefined): boolean {
  return merchant?.slug === PLATFORM_CONSOLE_SLUG;
}
