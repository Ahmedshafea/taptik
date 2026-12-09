import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { getLandingTexts } from '@/lib/landing-content';
import { defaultLegalText } from '@/lib/legal-defaults';
import { productName } from '@/lib/product';
import { ContactDetails, LegalLinks } from './legal-footer';

/** The platform admin's own text, or the built-in draft until they write one. */
export async function LegalPage({ kind }: { kind: 'terms' | 'privacy' | 'refunds' }) {
  const locale = await getLocale();
  const texts = await getLandingTexts(locale);
  const body = texts[kind] || (await defaultLegalText(kind, locale));
  const t = await getTranslations('landing.footer');
  const appName = await productName(locale);
  const paragraphs = body.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);

  return (
    <div className="min-h-screen bg-white text-[#10201e]">
      <header className="border-b border-[#e3ecea]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link href="/" className="font-bold">{appName}</Link>
          <Link href="/" className="text-sm text-[#4a5b58] hover:text-[#10201e]">{t('home')}</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-3xl font-black">{t(kind)}</h1>
        <div className="mt-8 space-y-4 text-[15px] leading-relaxed text-[#2f3f3c]">
          {paragraphs.map((paragraph, index) => (
            <p key={index} className="whitespace-pre-line">{paragraph}</p>
          ))}
        </div>
        {/* the contact block comes from config, so it is here even with no admin text written */}
        <section className="mt-12 rounded-xl border border-[#e3ecea] bg-[#f8fbfa] p-5 text-sm text-[#2f3f3c]">
          <ContactDetails />
        </section>
        <div className="mt-8 border-t border-[#e3ecea] pt-4 text-sm text-[#4a5b58]">
          <LegalLinks />
        </div>
      </main>
    </div>
  );
}
