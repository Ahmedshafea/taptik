import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { getLandingTexts } from '@/lib/landing-content';
import { defaultLegalText } from '@/lib/legal-defaults';
import { ContactDetails, LegalLinks, TaxNumber } from './legal-footer';
import { BrandLogo } from './brand-logo';

/** The platform admin's own text, or the built-in draft until they write one. */
export async function LegalPage({ kind }: { kind: 'terms' | 'privacy' | 'refunds' }) {
  const locale = await getLocale();
  const texts = await getLandingTexts(locale);
  const body = texts[kind] || (await defaultLegalText(kind, locale));
  const t = await getTranslations('landing.footer');
  const paragraphs = body.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);

  return (
    <div className="min-h-screen bg-white text-[#10201e]">
      <header className="border-b border-[#e3ecea]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link href="/">
            <BrandLogo locale={locale} className="h-6" />
          </Link>
          <Link href="/" className="text-sm text-[#4a5b58] hover:text-[#10201e]">{t('home')}</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-3xl font-black">{t(kind)}</h1>
        <div className="mt-8 space-y-4 text-[15px] leading-relaxed text-[#2f3f3c]">
          {paragraphs.map((paragraph, index) => (
            <LegalBlock key={index} text={paragraph} />
          ))}
        </div>
        {/* the contact block comes from config, so it is here even with no admin text written */}
        <section className="mt-12 rounded-xl border border-[#e3ecea] bg-[#f8fbfa] p-5 text-sm text-[#2f3f3c]">
          <ContactDetails />
        </section>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#e3ecea] pt-4 text-sm text-[#4a5b58]">
          <LegalLinks />
          <TaxNumber />
        </div>
      </main>
    </div>
  );
}

/** **bold** inside a line */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={index} className="font-bold text-[#10201e]">{part.slice(2, -2)}</strong> : part
      )}
    </>
  );
}

/**
 * One block of the admin's text, read as simple markdown so a pasted document keeps its
 * shape: «## » headings, «- » and «1. » lists, «---» rules, **bold**. Plain text stays a paragraph.
 */
function LegalBlock({ text }: { text: string }) {
  const lines = text.split('\n');
  if (/^-{3,}$/.test(text.trim())) return <hr className="border-[#e3ecea]" />;
  if (lines.length === 1 && /^#{1,3}\s/.test(text)) {
    const level = text.match(/^#+/)![0].length;
    const body = text.replace(/^#+\s*/, '');
    // the page has its own title: a document's «# » title reads as a section here
    return level <= 2 ? (
      <h2 className="pt-4 text-xl font-black text-[#10201e]">
        <Inline text={body} />
      </h2>
    ) : (
      <h3 className="pt-2 text-lg font-bold text-[#10201e]">
        <Inline text={body} />
      </h3>
    );
  }
  const bullet = /^\s*-\s+/;
  const numbered = /^\s*\d+[.)]\s+/;
  if (lines.every((line) => bullet.test(line) || /^\s{2,}\S/.test(line))) {
    return (
      <ul className="list-disc space-y-1 ps-6">
        {lines.filter((line) => bullet.test(line)).map((line, index) => (
          <li key={index}>
            <Inline text={line.replace(bullet, '')} />
          </li>
        ))}
      </ul>
    );
  }
  if (lines.every((line) => numbered.test(line) || /^\s{2,}\S/.test(line))) {
    // a numbered item may carry its own indented «- » lines
    const items: { head: string; subs: string[] }[] = [];
    for (const line of lines) {
      if (numbered.test(line)) items.push({ head: line.replace(numbered, ''), subs: [] });
      else items[items.length - 1]?.subs.push(line.replace(/^\s*-\s*/, '').trim());
    }
    return (
      <ol className="list-decimal space-y-1 ps-6">
        {items.map((item, index) => (
          <li key={index}>
            <Inline text={item.head} />
            {item.subs.length ? (
              <ul className="mt-1 list-disc space-y-0.5 ps-5">
                {item.subs.map((sub, subIndex) => (
                  <li key={subIndex}>
                    <Inline text={sub} />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <p className="whitespace-pre-line">
      <Inline text={text} />
    </p>
  );
}
