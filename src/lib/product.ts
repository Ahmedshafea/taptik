import { cache } from 'react';
import { getPlatformSetting } from './repo';

/**
 * The product's identity, editable from the platform admin.
 *
 * Everything the customer or the shop owner sees as the product name, tagline
 * or logo comes from here, and here reads the `platform_settings` rows the
 * admin page writes. With nothing saved it falls back to the defaults below,
 * so the app boots with a name even on a brand-new database.
 */
export const DEFAULT_PRODUCT = {
  nameAr: 'TapTik',
  nameEn: 'TapTik',
  taglineAr: 'منيو إلكتروني وإدارة طلبات للمطاعم والكافيهات',
  taglineEn: 'Digital menus and order management for restaurants and cafés',
} as const;

export interface ProductIdentity {
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  logoUrl: string | null;
}

export const PRODUCT_KEYS = {
  nameAr: 'product_name_ar',
  nameEn: 'product_name_en',
  taglineAr: 'product_tagline_ar',
  taglineEn: 'product_tagline_en',
  logoUrl: 'product_logo_url',
} as const;

export const PRODUCT_LABELS = {
  nameAr: 'اسم المنتج بالعربي',
  nameEn: 'Product name (English)',
  taglineAr: 'وصف المنتج بالعربي',
  taglineEn: 'Product tagline (English)',
  logoUrl: 'لوجو المنتج',
} as const;

export const getProduct = cache(async (): Promise<ProductIdentity> => {
  const [nameAr, nameEn, taglineAr, taglineEn, logoUrl] = await Promise.all([
    getPlatformSetting(PRODUCT_KEYS.nameAr),
    getPlatformSetting(PRODUCT_KEYS.nameEn),
    getPlatformSetting(PRODUCT_KEYS.taglineAr),
    getPlatformSetting(PRODUCT_KEYS.taglineEn),
    getPlatformSetting(PRODUCT_KEYS.logoUrl),
  ]);

  return {
    nameAr: nameAr ?? DEFAULT_PRODUCT.nameAr,
    nameEn: nameEn ?? DEFAULT_PRODUCT.nameEn,
    taglineAr: taglineAr ?? DEFAULT_PRODUCT.taglineAr,
    taglineEn: taglineEn ?? DEFAULT_PRODUCT.taglineEn,
    logoUrl,
  };
});

export async function productName(locale?: string | null): Promise<string> {
  const product = await getProduct();
  return locale === 'en' ? product.nameEn : product.nameAr;
}

export async function productTagline(locale?: string | null): Promise<string> {
  const product = await getProduct();
  return locale === 'en' ? product.taglineEn : product.taglineAr;
}

export async function productInitial(locale?: string | null): Promise<string> {
  return (await productName(locale)).slice(0, 1);
}
