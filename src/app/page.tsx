import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Check } from 'lucide-react';
import { currentUser, homeForStaff } from '@/lib/auth';
import { getStaffByUserId, getPublicMenu } from '@/lib/repo';
import { listPlans, planLabel, planTagline } from '@/lib/billing/entitlements';
import { planIntroFor } from '@/lib/repo/plans';
import { getLandingTexts } from '@/lib/landing-content';
import { trialTexts } from '@/lib/trial-copy';
import { resolveTrialDays } from '@/lib/billing/trial';
import { getBillingConfig } from '@/lib/platform-config';
import { planPoints } from '@/lib/plan-points';
import LocaleSwitcher from '@/components/locale-switcher';
import { BrandLogo } from '@/components/brand-logo';
import { productTagline } from '@/lib/product';
import { ContactDetails, LegalLinks, TaxNumber } from '@/components/legal-footer';
import { getContact, contactWhatsappHref } from '@/lib/contact';
import { LandingMenu } from '@/components/landing-menu';
import { WhatsAppIcon } from '@/components/whatsapp-icon';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('landing');
  const texts = await getLandingTexts(await getLocale());
  const title = texts.seoTitle || t('metaTitle');
  const description = texts.seoDescription || t('metaDescription');
  return { title, description, openGraph: { title, description, type: 'website' } };
}

const STEPS = [
  { key: 'scan', img: 'illus-scan.svg' },
  { key: 'order', img: 'illus-choose.svg' },
  { key: 'receive', img: 'illus-receive.svg' },
] as const;
const FEATURES = [
  { key: 'menu', img: 'zaytoun-menu.webp', fit: 'cover' },
  { key: 'orders', img: 'illus-orders.svg', fit: 'contain' },
  { key: 'manage', img: 'illus-manage.svg', fit: 'contain' },
  { key: 'loyalty', img: 'loyalty-card.svg', fit: 'cover' },
] as const;
const AUDIENCES = [
  { key: 'cafes', img: 'illus-cafe.svg' },
  { key: 'restaurants', img: 'illus-restaurant.svg' },
  { key: 'fast', img: 'illus-fast.svg' },
  { key: 'chains', img: 'illus-chain.svg' },
] as const;
const FAQS = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8'] as const;

/**
 * The menu the home page offers as a live example: a real restaurant's page, not a
 * picture of one. A visitor taps it and sees exactly what a guest sees. It only
 * renders when that menu actually loads, so a renamed or deleted example can never
 * leave a dead link in the hero.
 */
const DEMO_MENU_SLUG = 'zaytoun';

/**
 * Features the plan records still list but the product does not deliver, so they stay
 * off the page until they work: the loyalty points export does not exist for a shop,
 * and messaging customers only delivers through Google Wallet or phone notifications,
 * neither of which is set up. Remove an entry here once the feature is real.
 */
const UNDELIVERED = [/excel/i, /رسائل لعملاء الولاء/, /wallet messages/i];

/**
 * A phone with a real screenshot inside. Screens are 600×1298.
 * The frame is deliberately plain: a thin metal rim, one soft shadow, no gloss,
 * so the screen inside is what the eye lands on.
 */
function Phone({ src, alt, className = '', eager = false }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    <div
      className={`rounded-[2.4rem] bg-gradient-to-b from-[#243330] to-[#0b1412] p-[6px] ring-1 ring-black/10 shadow-[0_2px_1px_0_rgba(255,255,255,0.14)_inset,0_36px_70px_-28px_rgba(8,40,36,0.6)] ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/landing/${src}.webp`}
        alt={alt}
        width={600}
        height={1298}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className="block h-auto w-full rounded-[2rem]"
      />
    </div>
  );
}

/**
 * One tile for every picture on the page: same shape, same frame, same weight, so
 * the sections read as one design. Portrait, because the product is used on a phone.
 */
function Tile({ src, alt, fit = 'cover', className = '' }: { src: string; alt: string; fit?: 'cover' | 'contain'; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-[#dbe6e3] bg-[#eef5f3] shadow-[0_18px_40px_-26px_rgba(8,40,36,0.55)] ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/landing/${src}`} alt={alt} loading="lazy" decoding="async" className={`block h-full w-full ${fit === 'contain' ? 'object-contain' : 'object-cover object-top'}`} />
    </div>
  );
}

export default async function LandingPage() {
  // The landing page is public for everyone, signed in or not. A session only
  // changes the header: the account's own name and the door to their app.
  const user = await currentUser();
  const staff = user ? await getStaffByUserId(user.id) : null;
  const homeHref = staff ? homeForStaff(staff) : '/onboarding';

  const t = await getTranslations('landing');
  const tNav = await getTranslations('nav');
  const locale = await getLocale();
  const plans = await listPlans();
  const texts = await getLandingTexts(locale);
  const [demoMenu, contact] = await Promise.all([getPublicMenu(DEMO_MENU_SLUG), getContact()]);
  const demoHref = demoMenu ? `/m/${encodeURIComponent(demoMenu.branch.menu_slug)}` : null;
  const whatsappHref = contactWhatsappHref(contact.whatsapp) || null;
  const pointsByPlan = new Map(await Promise.all(plans.map(async (plan) => [plan.id, await planPoints(plan)] as const)));
  // an intro price per plan, shown as «first N months, then the full price»
  const introByPlan = new Map(await Promise.all(plans.map(async (plan) => [plan.id, await planIntroFor(plan.id, plan.currency)] as const)));
  const tagline = await productTagline(locale);

  // the trial comes from the platform setting and each plan's override; the wording
  // follows what the plans actually offer
  const billing = await getBillingConfig();
  const platformTrial = { enabled: billing.trialEnabled, days: billing.trialDays };
  const auto = trialTexts(plans, platformTrial, t as never);
  const cta = texts.cta || auto.cta;
  const heroNote = texts.heroNote || t('hero.note');
  const pricingNote = texts.pricingNote || auto.pricingNote;
  const faq = texts.faq.length > 0 ? texts.faq : FAQS.map((key) => ({ q: t(`faq.${key}.q`), a: t(`faq.${key}.a`) }));
  const bannerExternal = /^https?:/i.test(texts.bannerLink);
  const trialDays = resolveTrialDays(platformTrial, null);

  return (
    <div className="min-h-screen bg-white text-[#10201e]">
      {texts.bannerText ? (
        <div data-testid="landing-banner" className="bg-[#0b2e2b] px-5 py-2 text-center text-sm font-semibold text-white">
          {texts.bannerLink ? (
            <a href={texts.bannerLink} className="underline-offset-4 hover:underline" {...(bannerExternal ? { target: '_blank', rel: 'noreferrer' } : {})}>
              {texts.bannerText}
            </a>
          ) : (
            texts.bannerText
          )}
        </div>
      ) : null}
      <header className="sticky top-0 z-30 border-b border-[#e3ecea] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLogo locale={locale} className="h-8 sm:h-9" />
            <span className="hidden max-w-[16rem] text-[11px] leading-tight text-[#5b6b68] lg:block">{tagline}</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-[#4a5b58] md:flex">
            <a href="#how" className="hover:text-[#10201e]">{t('nav.how')}</a>
            <a href="#pricing" className="hover:text-[#10201e]">{t('nav.pricing')}</a>
            <a href="#faq" className="hover:text-[#10201e]">{t('nav.faq')}</a>
          </nav>
          <div className="flex items-center gap-2">
            <LocaleSwitcher />
            {whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                data-testid="header-whatsapp"
                className="hidden items-center gap-2 rounded-lg border border-[#cfdcd9] px-3 py-2 text-sm font-semibold text-[#0f5c4d] hover:bg-[#f4f8f7] md:inline-flex"
              >
                <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
                {t('nav.whatsapp')}
              </a>
            ) : null}
            {user ? (
              <>
                <span
                  data-testid="landing-account-name"
                  className="max-w-[6.5rem] truncate text-sm font-semibold text-[#10201e] sm:max-w-[11rem]"
                >
                  {user.full_name || user.email}
                </span>
                <Link
                  href={homeHref}
                  data-testid="landing-account-home"
                  className="whitespace-nowrap rounded-lg bg-primary px-3.5 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90"
                >
                  {!staff ? t('nav.start') : staff.is_platform_admin ? tNav('admin') : tNav('dashboard')}
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-[#4a5b58] hover:text-[#10201e] sm:block">
                  {t('nav.login')}
                </Link>
                <Link href="/signup" className="whitespace-nowrap rounded-lg bg-primary px-3.5 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90">
                  {t('nav.start')}
                </Link>
              </>
            )}
            <LandingMenu
              links={[
                { href: '#how', label: t('nav.how') },
                { href: '#pricing', label: t('nav.pricing') },
                { href: '#faq', label: t('nav.faq') },
              ]}
              account={
                user
                  ? { href: homeHref, label: !staff ? t('nav.start') : staff.is_platform_admin ? tNav('admin') : tNav('dashboard') }
                  : { href: '/login', label: t('nav.login') }
              }
              whatsapp={whatsappHref}
              openLabel={t('menu.open')}
              closeLabel={t('menu.close')}
              whatsappLabel={t('nav.whatsapp')}
            />
          </div>
        </div>
      </header>

      {/* Hero: the offer in the owner's own words, with three real menus beside it */}
      <section className="relative overflow-hidden bg-[radial-gradient(120%_90%_at_80%_0%,#e3f1ee_0%,#ffffff_60%)]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-24">
          <div className="landing-rise space-y-5">
            <p className="text-sm font-bold text-primary">{t('hero.eyebrow')}</p>
            <h1 className="text-[2.35rem] font-black leading-[1.15] tracking-tight md:text-[3.25rem]">{texts.heroTitle || t('hero.title')}</h1>
            <p className="max-w-xl text-lg leading-relaxed text-[#4a5b58]">{texts.heroSubtitle || t('hero.subtitle')}</p>
            <p className="max-w-xl text-[15px] leading-relaxed text-[#5b6b68]">{t('hero.subtitle2')}</p>
            <p className="max-w-xl text-[15px] font-semibold text-[#0f5c4d]">{t('hero.flat')}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/signup" data-testid="hero-cta" className="rounded-xl bg-primary px-6 py-3.5 text-base font-bold text-primary-foreground shadow-sm hover:bg-primary/90">
                {trialDays > 0 ? t('hero.ctaTrial') : cta}
              </Link>
              <a href="#pricing" className="rounded-xl border border-[#cfdcd9] bg-white px-6 py-3.5 text-base font-bold hover:bg-[#f4f8f7]">
                {t('hero.ctaSecondary')}
              </a>
            </div>
            {trialDays > 0 ? (
              <p className="inline-flex flex-wrap items-center gap-2 rounded-full bg-[#e7f3ef] px-4 py-1.5 text-sm font-bold text-[#0f5c4d]">
                {t('hero.trialBadge')}
                <span className="font-normal text-[#4a5b58]">· {t('hero.trialBadgeNote')}</span>
              </p>
            ) : null}
            {demoHref ? (
              <Link
                href={demoHref}
                data-testid="hero-demo"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0f5c4d] underline underline-offset-4 hover:text-[#0b2e2b]"
              >
                {t('hero.demoLink')}
                <span aria-hidden>←</span>
              </Link>
            ) : null}
            <p className="text-sm text-[#5b6b68]">{heroNote}</p>
          </div>

          <div className="landing-rise-late relative mx-auto h-[480px] w-full max-w-[540px] sm:h-[580px]" aria-label={t('hero.phonesAlt')}>
            {/* one soft light behind the screens, so the frames sit on something */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-6 bottom-8 top-4 rounded-[3rem] bg-[radial-gradient(65%_60%_at_50%_30%,#dcefe9_0%,#f5faf8_62%,transparent_100%)]"
            />
            {/* the guest's side: the order they track, the menu itself, and the item page */}
            <div className="absolute start-0 top-16 w-[34%] -rotate-2">
              <div className="landing-float-slow">
                <Phone src="order-track" alt={t('alt.orderTrack')} />
              </div>
            </div>
            <div className="absolute end-0 top-16 w-[34%] rotate-2">
              <div className="landing-float-slow">
                <Phone src="grill-item" alt={t('alt.itemSheet')} />
              </div>
            </div>
            <div className="absolute start-1/2 top-0 z-10 w-[46%] -translate-x-1/2 rtl:translate-x-1/2">
              <div className="landing-float">
                <Phone src="grill-menu" alt={t('alt.menuGrill')} eager />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* What the system is: four things, in the owner's words */}
      <section id="features" className="scroll-mt-20 border-t border-[#e3ecea]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="max-w-2xl text-3xl font-black leading-tight md:text-4xl">{t('features.title')}</h2>
          <div className="mt-12 grid gap-6 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div key={feature.key} className="overflow-hidden rounded-2xl border border-[#e3ecea] bg-white">
                <Tile src={feature.img} alt={t(`features.${feature.key}.title`)} fit={feature.fit} className="aspect-[4/3] rounded-none border-0 shadow-none" />
                <div className="p-6">
                  <p className="text-lg font-extrabold">{t(`features.${feature.key}.title`)}</p>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#4a5b58]">{t(`features.${feature.key}.text`)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works: three steps */}
      <section id="how" className="scroll-mt-20 border-t border-[#e3ecea]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('how.title')}</h2>
          </div>
          <ol className="mt-12 grid gap-10 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.key} className="flex flex-col gap-5">
                <Tile src={step.img} alt={t(`how.${step.key}.title`)} fit="cover" className="aspect-[4/3] w-full" />
                <div>
                  <p className="flex items-center gap-2 text-lg font-extrabold">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-[#10201e] text-sm text-white" dir="ltr">
                      {index + 1}
                    </span>
                    {t(`how.${step.key}.title`)}
                  </p>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#4a5b58]">{t(`how.${step.key}.text`)}</p>
                  {index === 0 && demoHref ? (
                    <Link href={demoHref} className="mt-2 inline-block text-sm font-bold text-primary underline underline-offset-4">
                      {t('how.seeExample')}
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-10 max-w-2xl text-[15px] leading-relaxed text-[#5b6b68]">{t('how.note')}</p>
        </div>
      </section>

      {/* Done-for-you: the offer the ads make, in the place where it convinces */}
      <section className="border-t border-[#e3ecea] bg-[#0b2e2b] text-white" data-testid="done-for-you">
        <div className="mx-auto grid max-w-6xl items-center gap-6 px-5 py-14 md:grid-cols-[1.5fr_1fr]">
          <div>
            <h2 className="text-2xl font-black leading-tight md:text-3xl">{t('offer.title')}</h2>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#cfe3df]">{t('offer.text')}</p>
          </div>
          {whatsappHref ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              data-testid="offer-whatsapp"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 text-base font-bold text-[#0b2e2b] hover:bg-[#f3f8f7] md:justify-self-end"
            >
              <WhatsAppIcon className="h-5 w-5 text-[#25D366]" />
              {t('offer.cta')}
            </a>
          ) : null}
        </div>
      </section>

      {/* Pricing: every plan has every feature; plans differ by their limits */}
      <section id="pricing" className="scroll-mt-20 border-t border-[#e3ecea] bg-[#f3f8f7]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('pricing.title')}</h2>
            <p className="mt-3 text-lg leading-relaxed text-[#4a5b58]">{t('pricing.subtitle')}</p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {plans.map((plan) => {
              const featured = plan.is_featured;
              const intro = introByPlan.get(plan.id) ?? null;
              const points = (pointsByPlan.get(plan.id) ?? []).filter((point) => !UNDELIVERED.some((pattern) => pattern.test(point)));
              return (
                <div
                  key={plan.id}
                  data-plan={plan.id}
                  data-featured={featured ? '1' : undefined}
                  className={`relative flex flex-col rounded-2xl p-6 ${featured ? 'bg-[#0b2e2b] text-white' : 'border border-[#d5e1de] bg-white'}`}
                >
                  {featured ? (
                    <span className="absolute -top-3 start-6 rounded-full bg-[#f2b632] px-3 py-1 text-xs font-extrabold text-[#0b2e2b]">{t('pricing.popular')}</span>
                  ) : null}
                  <p className="text-base font-extrabold">{planLabel(plan, locale)}</p>
                  <p className={`text-sm ${featured ? 'text-[#9dbcb6]' : 'text-[#5b6b68]'}`}>{planTagline(plan, locale)}</p>
                  {intro ? (
                    <>
                      <p className="mt-5 flex items-baseline gap-1.5">
                        <span className="text-4xl font-black" dir="ltr">{intro.price}</span>
                        <span className={`text-sm font-semibold ${featured ? 'text-[#9dbcb6]' : 'text-[#5b6b68]'}`}>{t('pricing.perMonth')}</span>
                      </p>
                      <p className={`mt-1 text-xs font-bold ${featured ? 'text-[#f2b632]' : 'text-primary'}`}>
                        {t('pricing.introThen', { months: intro.months, intro: intro.price, price: plan.price })}
                      </p>
                    </>
                  ) : (
                    <p className="mt-5 flex items-baseline gap-1.5">
                      <span className="text-4xl font-black" dir="ltr">{plan.price}</span>
                      <span className={`text-sm font-semibold ${featured ? 'text-[#9dbcb6]' : 'text-[#5b6b68]'}`}>{t('pricing.perMonth')}</span>
                    </p>
                  )}
                  <ul className="mt-5 flex-1 space-y-2.5 text-sm">
                    {points.map((point) => (
                      <li key={point} className="flex items-start gap-2">
                        <Check className={`mt-0.5 h-4 w-4 shrink-0 ${featured ? 'text-[#f2b632]' : 'text-primary'}`} strokeWidth={3} />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={`/signup?plan=${encodeURIComponent(plan.id)}`}
                    data-testid={`pricing-cta-${plan.id}`}
                    className={`mt-6 rounded-xl px-4 py-3 text-center text-sm font-bold ${featured ? 'bg-[#f2b632] text-[#0b2e2b] hover:bg-[#f5c552]' : 'border border-primary text-primary hover:bg-primary/5'}`}
                  >
                    {resolveTrialDays(platformTrial, plan.trial_days) > 0
                      ? t('pricing.cta', { n: resolveTrialDays(platformTrial, plan.trial_days) })
                      : t('nav.start')}
                  </Link>
                </div>
              );
            })}
          </div>
          <p className="mt-5 text-sm text-[#5b6b68]">{pricingNote}</p>
        </div>
      </section>

      {/* Loyalty: the reason a guest comes back */}
      <section className="border-t border-[#e3ecea]">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-[1fr_1.3fr] md:items-start">
          <div>
            <p className="text-[5rem] font-black leading-none text-primary" aria-hidden>
              {t('loyalty.big')}
            </p>
            <h2 className="mt-4 text-3xl font-black leading-tight md:text-4xl">{t('loyalty.title')}</h2>
            <div className="mt-8">
              <Tile src="loyalty-card.svg" alt={t('loyalty.title')} className="aspect-[4/5] w-[62%] max-w-[260px]" />
            </div>
          </div>
          <div className="space-y-4 text-[15px] leading-relaxed text-[#4a5b58]">
            <p className="text-lg text-[#10201e]">{t('loyalty.lead')}</p>
            <p className="font-semibold text-[#10201e]">{t('loyalty.sub')}</p>
            <ul className="space-y-2">
              {[0, 1, 2, 3, 4].map((index) => (
                <li key={index} className="flex items-start gap-2">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-primary" strokeWidth={3} />
                  <span>{t(`loyalty.points.${index}` as never)}</span>
                </li>
              ))}
            </ul>
            <p className="pt-2 font-semibold text-[#0f5c4d]">{t('loyalty.close')}</p>
          </div>
        </div>
      </section>

      {/* Who it fits */}
      <section className="border-t border-[#e3ecea] bg-[#f3f8f7]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('audiences.title')}</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AUDIENCES.map(({ key, img }) => (
              <div key={key} className="overflow-hidden rounded-2xl border border-[#d5e1de] bg-white">
                <Tile src={img} alt={t(`audiences.${key}.title`)} fit="cover" className="aspect-[4/3] rounded-none border-0 shadow-none" />
                <div className="p-5">
                  <p className="text-base font-extrabold">{t(`audiences.${key}.title`)}</p>
                  <p className="mt-2 text-sm leading-relaxed text-[#4a5b58]">{t(`audiences.${key}.text`)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-[#e3ecea]">
        <div className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="text-3xl font-black md:text-4xl">{t('faq.title')}</h2>
          <div className="mt-8 divide-y divide-[#d5e1de] border-y border-[#d5e1de]">
            {faq.map((item, index) => (
              <details key={index} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span className="text-xl leading-none text-primary transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-[#4a5b58]">{item.a}</p>
              </details>
            ))}
          </div>
          {whatsappHref ? (
            <p className="mt-6 text-sm text-[#5b6b68]">
              {t('faq.contactLead')}{' '}
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                data-testid="faq-whatsapp"
                className="font-bold text-[#0f5c4d] underline underline-offset-4 hover:text-[#0b2e2b]"
              >
                {t('faq.contactLink')}
              </a>
            </p>
          ) : null}
        </div>
      </section>

      {/* Closing call */}
      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-14 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-black md:text-3xl">{texts.closingTitle || t('closing.title')}</h2>
            <p className="mt-2 max-w-2xl text-base opacity-85">{texts.closingText || t('closing.text')}</p>
            <p className="mt-2 text-sm opacity-80">{t('closing.note')}</p>
          </div>
          <Link href="/signup" className="shrink-0 rounded-xl bg-white px-6 py-3.5 text-base font-bold text-[#0b2e2b] hover:bg-[#f3f8f7]">
            {t('closing.cta')}
          </Link>
        </div>
      </section>

      <footer className="border-t border-[#e3ecea]">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-8 text-sm text-[#5b6b68]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <BrandLogo locale={locale} className="h-6" />
              <span className="text-[13px]">{t('footer.madeFor')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/login" className="hover:text-[#10201e]">{t('nav.login')}</Link>
              <Link href="/signup" className="hover:text-[#10201e]">{t('nav.start')}</Link>
              <LegalLinks />
              <span>© {new Date().getFullYear()} {t('footer.rights')}</span>
            </div>
          </div>
          <div className="text-xs">
            <ContactDetails />
            <TaxNumber className="mt-1" />
          </div>
        </div>
      </footer>

      {/* The phone header cannot hold a WhatsApp button next to the logo, so it floats */}
      {whatsappHref ? (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noreferrer"
          aria-label={t('nav.whatsapp')}
          data-testid="float-whatsapp"
          className="fixed bottom-4 end-4 z-30 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg ring-4 ring-white/60 md:hidden"
        >
          <WhatsAppIcon className="h-7 w-7" />
        </a>
      ) : null}
    </div>
  );
}
