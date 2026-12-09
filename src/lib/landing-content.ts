import { cache } from 'react';
import { one } from './db';

/**
 * Texts of the public home page that the platform admin edits from the
 * console, one set per language. An empty field shows the built-in text, so
 * the page is never blank. Stored as one JSON value in platform_settings.
 */
export interface FaqItem {
  q: string;
  a: string;
}

export interface LandingTexts {
  heroTitle: string;
  heroSubtitle: string;
  heroNote: string;
  cta: string;
  pricingNote: string;
  closingTitle: string;
  closingText: string;
  /** empty list = the built-in questions */
  faq: FaqItem[];
  bannerText: string;
  bannerLink: string;
  seoTitle: string;
  seoDescription: string;
  /** plain text; the built-in draft shows until the admin writes their own */
  terms: string;
  privacy: string;
  refunds: string;
}

export type LandingLocale = 'ar' | 'en';
export type LandingContent = Record<LandingLocale, LandingTexts>;

export const LANDING_KEY = 'landing_content';
export const LANDING_TEXT_FIELDS = [
  'heroTitle',
  'heroSubtitle',
  'heroNote',
  'cta',
  'pricingNote',
  'closingTitle',
  'closingText',
  'bannerText',
  'bannerLink',
  'seoTitle',
  'seoDescription',
  'terms',
  'privacy',
  'refunds',
] as const satisfies readonly (keyof LandingTexts)[];

const LIMITS: Record<(typeof LANDING_TEXT_FIELDS)[number], number> = {
  heroTitle: 160,
  heroSubtitle: 500,
  heroNote: 300,
  cta: 40,
  pricingNote: 400,
  closingTitle: 160,
  closingText: 300,
  bannerText: 200,
  bannerLink: 300,
  seoTitle: 90,
  seoDescription: 300,
  terms: 20000,
  privacy: 20000,
  refunds: 20000,
};

export function emptyTexts(): LandingTexts {
  return {
    heroTitle: '',
    heroSubtitle: '',
    heroNote: '',
    cta: '',
    pricingNote: '',
    closingTitle: '',
    closingText: '',
    faq: [],
    bannerText: '',
    bannerLink: '',
    seoTitle: '',
    seoDescription: '',
    terms: '',
    privacy: '',
    refunds: '',
  };
}

/** Keeps only known fields, trimmed and cut to size. Links must be http(s) or start with "/" or "#". */
export function cleanTexts(input: Partial<Record<string, unknown>>): LandingTexts {
  const out = emptyTexts();
  for (const field of LANDING_TEXT_FIELDS) {
    out[field] = String(input[field] ?? '').trim().slice(0, LIMITS[field]);
  }
  if (out.bannerLink && !/^(https?:\/\/|\/|#)/i.test(out.bannerLink)) out.bannerLink = '';
  const faq = Array.isArray(input.faq) ? input.faq : [];
  out.faq = faq
    .map((item) => ({
      q: String((item as FaqItem)?.q ?? '').trim().slice(0, 200),
      a: String((item as FaqItem)?.a ?? '').trim().slice(0, 1200),
    }))
    .filter((item) => item.q && item.a)
    .slice(0, 20);
  return out;
}

async function readContent(): Promise<LandingContent> {
  const row = await one<{ value: string | null }>('select value from platform_settings where key = ?', [LANDING_KEY]);
  let parsed: Partial<Record<LandingLocale, Record<string, unknown>>> = {};
  try {
    parsed = row?.value ? JSON.parse(row.value) : {};
  } catch {
    parsed = {};
  }
  return { ar: cleanTexts(parsed.ar ?? {}), en: cleanTexts(parsed.en ?? {}) };
}

export const getLandingContent = cache(readContent);

export async function getLandingTexts(locale: string): Promise<LandingTexts> {
  const content = await getLandingContent();
  return locale === 'en' ? content.en : content.ar;
}
