import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Check } from 'lucide-react';
import { currentUser, homeForStaff } from '@/lib/auth';
import { getStaffByUserId } from '@/lib/repo';
import { listPlans } from '@/lib/billing/entitlements';
import LocaleSwitcher from '@/components/locale-switcher';
import { ProductMark } from '@/components/product-mark';
import { productName, productTagline } from '@/lib/product';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('landing');
  return { title: t('metaTitle'), description: t('metaDescription') };
}

const TEMPLATES = ['classic', 'night', 'bakery', 'visual', 'coastal', 'bistro', 'asian', 'finedining', 'fastfood', 'table'] as const;
const JOURNEY = [
  { key: 'pick', img: 'item-sheet' },
  { key: 'cart', img: 'cart' },
  { key: 'track', img: 'tracking' },
] as const;
const SETUP = ['step1', 'step2', 'step3'] as const;
const FAQS = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'] as const;

/** A phone with a real screenshot inside. Screens are 600×1298. */
function Phone({ src, alt, className = '', eager = false }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    <div className={`rounded-[2.2rem] bg-[#0f1716] p-[7px] shadow-[0_30px_60px_-20px_rgba(8,40,36,0.45)] ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/landing/${src}.webp`}
        alt={alt}
        width={600}
        height={1298}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        className="block h-auto w-full rounded-[1.8rem]"
      />
    </div>
  );
}

/** A desktop screen in a light browser frame. */
function Screen({ src, alt, width = 1600, height = 1000 }: { src: string; alt: string; width?: number; height?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[#d5e1de] bg-white shadow-[0_24px_60px_-24px_rgba(8,40,36,0.35)]">
      <div className="flex items-center gap-1.5 border-b border-[#e3ecea] bg-[#f4f8f7] px-3 py-2" dir="ltr" aria-hidden>
        <span className="h-2.5 w-2.5 rounded-full bg-[#d9e3e1]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#d9e3e1]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#d9e3e1]" />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/landing/${src}.webp`} alt={alt} width={width} height={height} loading="lazy" decoding="async" className="block h-auto w-full" />
    </div>
  );
}

function Points({ items, tone = 'light' }: { items: string[]; tone?: 'light' | 'dark' }) {
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-[15px] leading-relaxed">
          <span
            className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full ${tone === 'dark' ? 'bg-[#f2b632] text-[#0b2e2b]' : 'bg-primary text-primary-foreground'}`}
          >
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function LandingPage() {
  const user = await currentUser();
  if (user) {
    const staff = await getStaffByUserId(user.id);
    redirect(staff ? homeForStaff(staff) : '/onboarding');
  }

  const t = await getTranslations('landing');
  const tBilling = await getTranslations('billing');
  const locale = await getLocale();
  const plans = await listPlans();
  const appName = await productName(locale);
  const tagline = await productTagline(locale);
  const taglines = t.raw('pricing.taglines') as Record<string, string>;
  const planNames = tBilling.raw('planNames') as Record<string, string>;
  const list = (key: string) => t.raw(key) as string[];

  return (
    <div className="min-h-screen bg-white text-[#10201e]">
      <header className="sticky top-0 z-30 border-b border-[#e3ecea] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <Link href="/" className="flex items-center gap-2">
            <ProductMark locale={locale} className="h-9 w-9 text-sm" />
            <span className="leading-tight">
              <span className="block text-sm font-bold">{appName}</span>
              <span className="hidden text-[11px] text-[#5b6b68] sm:block">{tagline}</span>
            </span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-[#4a5b58] md:flex">
            <a href="#orders" className="hover:text-[#10201e]">{t('nav.orders')}</a>
            <a href="#loyalty" className="hover:text-[#10201e]">{t('nav.loyalty')}</a>
            <a href="#pricing" className="hover:text-[#10201e]">{t('nav.pricing')}</a>
            <a href="#faq" className="hover:text-[#10201e]">{t('nav.faq')}</a>
          </nav>
          <div className="flex items-center gap-2">
            <LocaleSwitcher />
            <Link href="/login" className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-[#4a5b58] hover:text-[#10201e] sm:block">
              {t('nav.login')}
            </Link>
            <Link href="/signup" className="whitespace-nowrap rounded-lg bg-primary px-3.5 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90">
              {t('nav.start')}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero: three real menus, three templates */}
      <section className="relative overflow-hidden bg-[radial-gradient(120%_90%_at_80%_0%,#e3f1ee_0%,#ffffff_60%)]">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-12 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-24">
          <div className="space-y-6">
            <p className="text-sm font-bold text-primary">{t('hero.eyebrow')}</p>
            <h1 className="text-[2.35rem] font-black leading-[1.15] tracking-tight md:text-[3.25rem]">{t('hero.title')}</h1>
            <p className="max-w-xl text-lg leading-relaxed text-[#4a5b58]">{t('hero.subtitle')}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/signup" className="rounded-xl bg-primary px-6 py-3.5 text-base font-bold text-primary-foreground shadow-sm hover:bg-primary/90">
                {t('hero.ctaPrimary')}
              </Link>
              <a href="#pricing" className="rounded-xl border border-[#cfdcd9] bg-white px-6 py-3.5 text-base font-bold hover:bg-[#f4f8f7]">
                {t('hero.ctaSecondary')}
              </a>
            </div>
            <p className="text-sm text-[#5b6b68]">{t('hero.note')}</p>
          </div>

          <div className="relative mx-auto h-[470px] w-full max-w-[520px] sm:h-[560px]" aria-label={t('hero.phonesAlt')}>
            <Phone src="menu-night" alt={t('alt.menuNight')} className="absolute start-0 top-14 w-[38%] -rotate-6 opacity-95" />
            <Phone src="menu-bakery" alt={t('alt.menuBakery')} className="absolute end-0 top-14 w-[38%] rotate-6 opacity-95" />
            <Phone src="menu-classic" alt={t('alt.menuClassic')} className="absolute start-1/2 top-0 z-10 w-[44%] -translate-x-1/2 rtl:translate-x-1/2" eager />
          </div>
        </div>
      </section>

      {/* Order journey */}
      <section id="orders" className="scroll-mt-20 border-t border-[#e3ecea]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('journey.title')}</h2>
            <p className="mt-3 text-lg leading-relaxed text-[#4a5b58]">{t('journey.subtitle')}</p>
          </div>
          <ol className="mt-12 grid gap-10 sm:grid-cols-3">
            {JOURNEY.map((step, index) => (
              <li key={step.key} className="flex flex-col gap-5">
                <Phone src={step.img} alt={t(`journey.${step.key}.title`)} className="mx-auto w-[62%] max-w-[260px] sm:w-[78%]" />
                <div>
                  <p className="flex items-center gap-2 text-lg font-extrabold">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-[#10201e] text-sm text-white" dir="ltr">
                      {index + 1}
                    </span>
                    {t(`journey.${step.key}.title`)}
                  </p>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#4a5b58]">{t(`journey.${step.key}.text`)}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-24 grid items-center gap-10 lg:grid-cols-[1fr_1.45fr]">
            <div className="space-y-5">
              <h3 className="text-2xl font-black leading-snug md:text-3xl">{t('board.title')}</h3>
              <p className="text-[15px] leading-relaxed text-[#4a5b58]">{t('board.text')}</p>
              <Points items={list('board.points')} />
            </div>
            <Screen src="orders" alt={t('board.title')} width={1600} height={1044} />
          </div>
        </div>
      </section>

      {/* Templates */}
      <section className="border-y border-[#e3ecea] bg-[#f3f8f7]">
        <div className="mx-auto max-w-6xl px-5 pt-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('templates.title')}</h2>
            <p className="mt-3 text-lg leading-relaxed text-[#4a5b58]">{t('templates.text')}</p>
          </div>
        </div>
        <div className="mt-10 overflow-x-auto pb-20 [scrollbar-width:thin]">
          <ul className="mx-auto flex w-max gap-4 px-5 lg:px-[max(1.25rem,calc((100vw-72rem)/2+1.25rem))]">
            {TEMPLATES.map((id) => (
              <li key={id} className="w-[190px] shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/menu-templates/${id}.jpg`}
                  alt={t(`templates.names.${id}`)}
                  width={720}
                  height={960}
                  loading="lazy"
                  decoding="async"
                  className="h-auto w-full rounded-2xl border border-[#d5e1de] bg-white shadow-sm"
                />
                <p className="mt-2 text-sm font-bold">{t(`templates.names.${id}`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Loyalty, on the dark band */}
      <section id="loyalty" className="scroll-mt-20 bg-[#0b2e2b] text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-[1fr_1.35fr]">
          <div className="space-y-5">
            <p className="text-sm font-bold text-[#f2b632]">{t('loyalty.eyebrow')}</p>
            <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('loyalty.title')}</h2>
            <p className="text-lg leading-relaxed text-[#c7dcd8]">{t('loyalty.text')}</p>
            <Points items={list('loyalty.points')} tone="dark" />
            <p className="text-sm text-[#9dbcb6]">{t('loyalty.plan')}</p>
          </div>
          <div className="relative">
            <div className="mx-auto max-w-[520px]">
              <Screen src="cashier" alt={t('alt.cashier')} width={1170} height={1260} />
            </div>
            <Phone src="card" alt={t('alt.card')} className="absolute -bottom-8 end-0 w-[36%] max-w-[200px] sm:end-[2%]" />
          </div>
        </div>
      </section>

      {/* Protection + numbers */}
      <section className="mx-auto max-w-6xl px-5 py-24">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.35fr]">
          <div className="space-y-5">
            <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('protect.title')}</h2>
            <p className="text-lg leading-relaxed text-[#4a5b58]">{t('protect.text')}</p>
            <Points items={list('protect.points')} />
          </div>
          <Screen src="alerts" alt={t('protect.title')} width={1590} height={450} />
        </div>

        <div className="mt-24 grid items-center gap-10 lg:grid-cols-[1fr_1.35fr]">
          <div className="space-y-5">
            <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('numbers.title')}</h2>
            <p className="text-lg leading-relaxed text-[#4a5b58]">{t('numbers.text')}</p>
            <Points items={list('numbers.points')} />
          </div>
          <Screen src="dashboard" alt={t('numbers.title')} width={1600} height={550} />
        </div>
      </section>

      {/* Setup */}
      <section className="border-y border-[#e3ecea] bg-[#f3f8f7]">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('setup.title')}</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {SETUP.map((step, index) => (
              <li key={step} className="border-t-2 border-[#10201e] pt-5">
                <p className="text-sm font-black text-primary" dir="ltr">{`0${index + 1}`}</p>
                <p className="mt-2 text-xl font-extrabold">{t(`setup.${step}.title`)}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-[#4a5b58]">{t(`setup.${step}.text`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 mx-auto max-w-6xl px-5 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-black leading-tight md:text-4xl">{t('pricing.title')}</h2>
          <p className="mt-3 text-lg leading-relaxed text-[#4a5b58]">{t('pricing.subtitle')}</p>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {plans.map((plan, index) => {
            const featured = index === plans.length - 1;
            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-2xl p-6 ${featured ? 'bg-[#0b2e2b] text-white' : 'border border-[#d5e1de] bg-white'}`}
              >
                <p className="text-base font-extrabold">{planNames[plan.id] ?? plan.name}</p>
                <p className={`text-sm ${featured ? 'text-[#9dbcb6]' : 'text-[#5b6b68]'}`}>{taglines[plan.id] ?? ''}</p>
                <p className="mt-5 text-4xl font-black" dir="ltr">
                  <span className="align-baseline">{plan.price}</span>
                  <span className={`ms-1 text-sm font-semibold ${featured ? 'text-[#9dbcb6]' : 'text-[#5b6b68]'}`}>
                    {plan.currency} / {t('pricing.perMonth')}
                  </span>
                </p>
                <ul className="mt-5 flex-1 space-y-2.5 text-sm">
                  <li className="flex items-center gap-2">
                    <Check className={`h-4 w-4 ${featured ? 'text-[#f2b632]' : 'text-primary'}`} strokeWidth={3} />
                    {plan.branch_limit === null ? tBilling('branchesUnlimited') : tBilling('branchesUpTo', { n: plan.branch_limit })}
                  </li>
                  {(plan.features.length === 0 ? [null] : plan.features).map((feature) => (
                    <li key={feature ?? 'none'} className="flex items-center gap-2">
                      <Check className={`h-4 w-4 ${featured ? 'text-[#f2b632]' : 'text-primary'}`} strokeWidth={3} />
                      {feature ? tBilling(`features.${feature}`) : tBilling('noExtras')}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/signup"
                  className={`mt-6 rounded-xl px-4 py-3 text-center text-sm font-bold ${featured ? 'bg-[#f2b632] text-[#0b2e2b] hover:bg-[#f5c552]' : 'border border-primary text-primary hover:bg-primary/5'}`}
                >
                  {t('pricing.cta')}
                </Link>
              </div>
            );
          })}
        </div>
        <p className="mt-5 text-sm text-[#5b6b68]">
          {t('pricing.trialNote')} {t('pricing.loyaltyNote')} {t('pricing.currencyNote')}
        </p>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-[#e3ecea] bg-[#f3f8f7]">
        <div className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="text-3xl font-black md:text-4xl">{t('faq.title')}</h2>
          <div className="mt-8 divide-y divide-[#d5e1de] border-y border-[#d5e1de]">
            {FAQS.map((item) => (
              <details key={item} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold [&::-webkit-details-marker]:hidden">
                  {t(`faq.${item}.q`)}
                  <span className="text-xl leading-none text-primary transition-transform group-open:rotate-45" aria-hidden>
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[15px] leading-relaxed text-[#4a5b58]">{t(`faq.${item}.a`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call */}
      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-14 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-black md:text-3xl">{t('closing.title')}</h2>
            <p className="mt-2 text-base opacity-85">{t('closing.text')}</p>
          </div>
          <Link href="/signup" className="shrink-0 rounded-xl bg-white px-6 py-3.5 text-base font-bold text-[#0b2e2b] hover:bg-[#f3f8f7]">
            {t('hero.ctaPrimary')}
          </Link>
        </div>
      </section>

      <footer className="border-t border-[#e3ecea]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-[#5b6b68] sm:flex-row sm:items-center sm:justify-between">
          <p>
            {appName} · {t('footer.madeFor')}
          </p>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-[#10201e]">{t('nav.login')}</Link>
            <Link href="/signup" className="hover:text-[#10201e]">{t('nav.start')}</Link>
            <span>
              © {new Date().getFullYear()} {t('footer.rights')}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
