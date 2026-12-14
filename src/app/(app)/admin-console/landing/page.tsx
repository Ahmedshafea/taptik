import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { getLandingContent, type LandingLocale } from '@/lib/landing-content';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { saveLandingAction } from '../actions';
import { FaqEditor } from './faq-editor';

export const dynamic = 'force-dynamic';

const FAQS = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'] as const;
const input = 'h-9 w-full rounded-md border bg-background px-3 text-sm';
const area = 'w-full rounded-md border bg-background px-3 py-2 text-sm';

export default async function AdminLandingPage({ searchParams }: { searchParams: Promise<{ lang?: string; saved?: string }> }) {
  await requirePlatformAdmin('full');
  const sp = await searchParams;
  const lang: LandingLocale = sp.lang === 'en' ? 'en' : 'ar';
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const t = await getTranslations('admin');
  // the built-in texts in the language being edited, shown as placeholders
  const d = await getTranslations({ locale: lang, namespace: 'landing' });
  const texts = (await getLandingContent())[lang];
  const faq = texts.faq.length > 0 ? texts.faq : FAQS.map((key) => ({ q: d(`faq.${key}.q`), a: d(`faq.${key}.a`) }));

  const field = (name: keyof typeof texts, label: string, placeholder: string, rows = 0, ltr = false) => (
    <label className="field flex flex-col">
      <span className="text-xs font-medium">{label}</span>
      {rows > 0 ? (
        <textarea name={name} rows={rows} dir={ltr ? 'ltr' : dir} defaultValue={String(texts[name] ?? '')} placeholder={placeholder} className={area} />
      ) : (
        <input name={name} dir={ltr ? 'ltr' : dir} defaultValue={String(texts[name] ?? '')} placeholder={placeholder} className={input} />
      )}
    </label>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('landingTitle')}</h1>
          <p className="page-subtitle">{t('landingSubtitle')}</p>
        </div>
        <div className="flex gap-1 rounded-lg border p-1 text-sm">
          {(['ar', 'en'] as const).map((code) => (
            <Link
              key={code}
              href={`/admin-console/landing?lang=${code}`}
              className={`rounded-md px-3 py-1 ${code === lang ? 'bg-primary font-semibold text-primary-foreground' : 'hover:bg-muted'}`}
            >
              {code === 'ar' ? 'العربي' : 'English'}
            </Link>
          ))}
        </div>
      </div>

      {sp.saved ? <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{t('landingSaved')}</p> : null}
      <p className="hint-text">{t('landingHelp')}</p>

      <form action={saveLandingAction} className="space-y-5" data-testid="landing-form">
        <input type="hidden" name="lang" value={lang} />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('landingHero')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {field('heroTitle', t('landingHeroTitle'), d('hero.title'))}
            {field('heroSubtitle', t('landingHeroSubtitle'), d('hero.subtitle'), 3)}
            <div className="grid gap-3 sm:grid-cols-2">
              {field('cta', t('landingCta'), d('hero.ctaPrimary'))}
              {field('heroNote', t('landingHeroNote'), d('hero.note'))}
            </div>
            <p className="hint-text">{t('landingCtaHelp')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('landingBanner')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            {field('bannerText', t('landingBannerText'), t('landingBannerPlaceholder'))}
            {field('bannerLink', t('landingBannerLink'), 'https://…', 0, true)}
            <p className="hint-text sm:col-span-2">{t('landingBannerHelp')}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('landingPricingClosing')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {field('pricingNote', t('landingPricingNote'), d('pricing.note'), 2)}
            {field('closingTitle', t('landingClosingTitle'), d('closing.title'))}
            {field('closingText', t('landingClosingText'), d('closing.text'))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('landingFaq')}</CardTitle>
          </CardHeader>
          <CardContent>
            <FaqEditor key={lang} initial={faq} dir={dir} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('landingSeo')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {field('seoTitle', t('landingSeoTitle'), d('metaTitle'))}
            {field('seoDescription', t('landingSeoDescription'), d('metaDescription'), 2)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('landingLegal')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p className="hint-text">{t('landingLegalHelp')}</p>
            {field('terms', t('landingTerms'), '', 8)}
            {field('privacy', t('landingPrivacy'), '', 8)}
            {field('refunds', t('landingRefunds'), '', 8)}
          </CardContent>
        </Card>

        <div className="sticky bottom-3 flex justify-end">
          <button type="submit" className="h-10 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground shadow">
            {t('landingSave')}
          </button>
        </div>
      </form>
    </div>
  );
}
