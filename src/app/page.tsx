import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import {
  Bike,
  Building2,
  CheckCircle2,
  ChefHat,
  FileSpreadsheet,
  QrCode,
  ReceiptText,
  Smartphone,
  Sparkles,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import { currentUser, homeForRole } from '@/lib/auth';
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

const FEATURES = [
  { key: 'menu', icon: UtensilsCrossed },
  { key: 'orders', icon: ReceiptText },
  { key: 'tableQr', icon: QrCode },
  { key: 'delivery', icon: Bike },
  { key: 'team', icon: Building2 },
  { key: 'log', icon: FileSpreadsheet },
  { key: 'loyalty', icon: Sparkles },
  { key: 'mobile', icon: Smartphone },
] as const;

const STEPS = ['step1', 'step2', 'step3'] as const;
const FAQS = ['q1', 'q2', 'q3', 'q4', 'q5'] as const;

export default async function LandingPage() {
  const user = await currentUser();
  if (user) {
    const staff = await getStaffByUserId(user.id);
    redirect(staff ? homeForRole(staff.role) : '/onboarding');
  }

  const t = await getTranslations('landing');
  const tBilling = await getTranslations('billing');
  const locale = await getLocale();
  const plans = await listPlans();
  const appName = await productName(locale);
  const tagline = await productTagline(locale);
  const taglines = t.raw('pricing.taglines') as Record<string, string>;
  const planNames = tBilling.raw('planNames') as Record<string, string>;

  const orderItems = t.raw('order.items') as { name: string; qty: string; price: string }[];

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b border-border/60 bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <Link href="/" className="flex items-center gap-2">
            <ProductMark locale={locale} className="h-9 w-9 text-sm" />
            <span className="leading-tight">
              <span className="block text-sm font-semibold">{appName}</span>
              <span className="hidden text-[11px] text-muted-foreground sm:block">{tagline}</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-5 text-sm text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground">
              {t('nav.features')}
            </a>
            <a href="#how" className="hover:text-foreground">
              {t('nav.how')}
            </a>
            <a href="#pricing" className="hover:text-foreground">
              {t('nav.pricing')}
            </a>
            <a href="#faq" className="hover:text-foreground">
              {t('nav.faq')}
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <LocaleSwitcher />
            <Link
              href="/login"
              className="hidden rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground sm:block"
            >
              {t('nav.login')}
            </Link>
            <Link
              href="/signup"
              className="whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              {t('nav.start')}
            </Link>
          </div>
        </div>
      </header>

      <section className="bg-gradient-to-b from-muted/60 to-background">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-14 md:py-20 lg:grid-cols-2">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
              <Store className="h-3.5 w-3.5" />
              {t('hero.eyebrow')}
            </span>
            <h1 className="text-3xl font-bold leading-tight md:text-4xl">{t('hero.title')}</h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground">{t('hero.subtitle')}</p>

            <ul className="space-y-2 text-sm">
              {(t.raw('hero.points') as string[]).map((point) => (
                <li key={point} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  {point}
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {t('hero.ctaPrimary')}
              </Link>
              <a
                href="#pricing"
                className="rounded-lg border border-border bg-background px-5 py-3 text-sm font-semibold hover:bg-muted"
              >
                {t('hero.ctaSecondary')}
              </a>
            </div>
            <p className="text-xs text-muted-foreground">{t('hero.note')}</p>
          </div>

          <div className="mx-auto w-full max-w-sm space-y-4">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{t('menu.merchant')}</p>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {t('menu.title')}
                </span>
              </div>
              <p className="mt-3 text-xs font-medium text-muted-foreground">{t('menu.section')}</p>
              <ul className="mt-1 divide-y divide-border/60">
                {(t.raw('menu.items') as { name: string; price: string; soldOut: boolean }[]).map((item) => (
                  <li key={item.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className={item.soldOut ? 'text-muted-foreground line-through' : ''}>{item.name}</span>
                    {item.soldOut ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        {t('menu.soldOut')}
                      </span>
                    ) : (
                      <span className="font-semibold">{item.price}</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-muted-foreground">{t('menu.note')}</p>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{t('order.title')}</p>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600">
                  {t('order.status')}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                <ChefHat className="h-3.5 w-3.5" />
                {t('order.table')}
              </p>
              <ul className="mt-3 divide-y divide-border/60">
                {orderItems.map((item) => (
                  <li key={item.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span>
                      {item.name}
                      <span className="ms-1 text-xs text-muted-foreground">× {item.qty}</span>
                    </span>
                    <span dir="ltr" className="text-xs font-medium">
                      {item.price}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-3 text-sm font-semibold">
                <span>{t('order.total')}</span>
                <span dir="ltr">{t('order.amount')}</span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{t('order.note')}</p>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-5 py-14">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl font-bold">{t('how.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('how.subtitle')}</p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <div key={step} className="rounded-2xl border border-border bg-card p-5">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {i + 1}
              </span>
              <h3 className="mt-4 text-base font-semibold">{t(`how.${step}.title`)}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(`how.${step}.text`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="border-y border-border/60 bg-muted/40">
        <div className="mx-auto max-w-6xl px-5 py-14">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-bold">{t('features.title')}</h2>
            <p className="text-sm text-muted-foreground">{t('features.subtitle')}</p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ key, icon: Icon }) => (
              <div key={key} className="rounded-2xl border border-border bg-background p-5">
                <Icon className="h-5 w-5 text-primary" />
                <h3 className="mt-3 text-sm font-semibold">{t(`features.${key}.title`)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(`features.${key}.text`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-6xl px-5 py-14">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl font-bold">{t('pricing.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('pricing.subtitle')}</p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {plans.map((plan) => (
            <div key={plan.id} className="flex flex-col rounded-2xl border border-border bg-card p-5">
              <p className="text-sm font-semibold">{planNames[plan.id] ?? plan.name}</p>
              <p className="text-xs text-muted-foreground">{taglines[plan.id] ?? ''}</p>
              <p className="mt-4 text-3xl font-bold">
                {plan.price}
                <span className="text-sm font-medium text-muted-foreground">
                  {' '}
                  {plan.currency} / {t('pricing.perMonth')}
                </span>
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-muted-foreground">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  {plan.branch_limit === null
                    ? tBilling('branchesUnlimited')
                    : tBilling('branchesUpTo', { n: plan.branch_limit })}
                </li>
                {plan.features.length === 0 ? (
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    {tBilling('noExtras')}
                  </li>
                ) : (
                  plan.features.map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                      {tBilling(`features.${f}`)}
                    </li>
                  ))
                )}
              </ul>
              <Link
                href="/signup"
                className="mt-5 rounded-lg border border-primary px-4 py-2 text-center text-sm font-semibold text-primary hover:bg-primary/10"
              >
                {t('pricing.cta')}
              </Link>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          {t('pricing.trialNote')} {t('pricing.loyaltyNote')} {t('pricing.currencyNote')}
        </p>
      </section>

      <section id="faq" className="border-t border-border/60 bg-muted/40">
        <div className="mx-auto max-w-3xl px-5 py-14">
          <h2 className="text-2xl font-bold">{t('faq.title')}</h2>
          <div className="mt-6 space-y-3">
            {FAQS.map((item) => (
              <details key={item} className="group rounded-xl border border-border bg-background p-4">
                <summary className="cursor-pointer text-sm font-semibold">{t(`faq.${item}.q`)}</summary>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(`faq.${item}.a`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-border/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            {appName} · {t('footer.madeFor')}
          </p>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-foreground">
              {t('nav.login')}
            </Link>
            <Link href="/signup" className="hover:text-foreground">
              {t('nav.start')}
            </Link>
            <span>
              © {new Date().getFullYear()} {t('footer.rights')}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
