import { getPublicMenu } from './repo';
import { brandColorFor, isBrandColor } from './brand';
import { getAppSettings } from './repo/alerts';
import { menuTemplateById } from './menu-templates';

/**
 * A restaurant's menu as an app on the guest's phone: its name, its colour and its
 * logo (card-icon.ts draws it), opening straight on the menu.
 */
export async function menuAppInfo(slug: string) {
  const menu = await getPublicMenu(slug);
  if (!menu) return null;
  const settings = await getAppSettings(menu.merchant.id);
  const template = menuTemplateById(settings.menu.template);
  const brand = isBrandColor(menu.merchant.brand_color) ? await brandColorFor(menu.merchant) : template.colors.primary || '#0f5c4f';
  const slugPath = `/m/${encodeURIComponent(menu.branch.menu_slug)}`;
  const logo = menu.merchant.logo_url || '';
  return {
    menu,
    brand,
    background: template.dark ? '#111111' : '#ffffff',
    name: menu.merchant.name,
    nameEn: settings.menu.nameEn || '',
    slugPath,
    logo,
    // the icon's address changes with the logo and colour, so phones fetch the new one
    iconVersion: encodeURIComponent(`${brand.replace('#', '')}-${logo.split('/').pop() ?? ''}`.slice(0, 80)),
  };
}
