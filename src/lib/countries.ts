export interface CountryOption {
  code: string;
  currency: string;
  ar: string;
  en: string;
}

export const COUNTRIES: CountryOption[] = [
  { code: 'SA', currency: 'SAR', ar: 'السعودية', en: 'Saudi Arabia' },
  { code: 'AE', currency: 'AED', ar: 'الإمارات', en: 'United Arab Emirates' },
  { code: 'EG', currency: 'EGP', ar: 'مصر', en: 'Egypt' },
  { code: 'KW', currency: 'KWD', ar: 'الكويت', en: 'Kuwait' },
  { code: 'QA', currency: 'QAR', ar: 'قطر', en: 'Qatar' },
  { code: 'BH', currency: 'BHD', ar: 'البحرين', en: 'Bahrain' },
  { code: 'OM', currency: 'OMR', ar: 'عمان', en: 'Oman' },
  { code: 'JO', currency: 'JOD', ar: 'الأردن', en: 'Jordan' },
  { code: 'IQ', currency: 'IQD', ar: 'العراق', en: 'Iraq' },
  { code: 'MA', currency: 'MAD', ar: 'المغرب', en: 'Morocco' },
  { code: 'DZ', currency: 'DZD', ar: 'الجزائر', en: 'Algeria' },
  { code: 'TN', currency: 'TND', ar: 'تونس', en: 'Tunisia' },
  { code: 'LY', currency: 'LYD', ar: 'ليبيا', en: 'Libya' },
  { code: 'SD', currency: 'SDG', ar: 'السودان', en: 'Sudan' },
  { code: 'TR', currency: 'TRY', ar: 'تركيا', en: 'Turkey' },
  { code: 'US', currency: 'USD', ar: 'أمريكا', en: 'United States' },
  { code: 'GB', currency: 'GBP', ar: 'بريطانيا', en: 'United Kingdom' },
  { code: 'EU', currency: 'EUR', ar: 'أوروبا', en: 'Europe' },
];

export const CURRENCIES = ['SAR', 'AED', 'EGP', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'IQD', 'MAD', 'DZD', 'TND', 'LYD', 'SDG', 'TRY', 'USD', 'GBP', 'EUR'];

export function countryLabel(code: string, locale: string) {
  const found = COUNTRIES.find((c) => c.code === code);
  if (!found) return code;
  return locale === 'ar' ? found.ar : found.en;
}
