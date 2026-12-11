import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { Check } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { getMerchantTheme } from '@/lib/repo';
import { THEMES, themeById } from '@/lib/themes';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { setThemeAction } from './store-actions';
import { MerchantDetailsForm } from './own-forms';

export const dynamic = 'force-dynamic';

/**
 * The shop's own settings: its details and the dashboard's colours. What guests
 * see is under Menu, and how orders work is under Orders.
 */
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('settings');
  const tM = await getTranslations('menuSettings');
  const locale = await getLocale();
  const saved = (await searchParams).saved === '1';
  const active = themeById(await getMerchantTheme(merchant.id));

  const links = [
    { href: '/billing', title: t('billingLink'), hint: t('billingLinkHint') },
    { href: '/menu/design', title: t('menuLookLink'), hint: t('menuLookHint') },
    { href: '/orders/settings', title: t('ordersLink'), hint: t('ordersLinkHint') },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{tM('saved')}</span> : null}
      </div>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="text-base">{t('merchant')}</CardTitle>
        </CardHeader>
        <CardContent>
          <MerchantDetailsForm merchant={merchant} locale={locale} />
        </CardContent>
      </Card>

      <section id="theme" className="rounded-xl border bg-card p-4" data-testid="dashboard-theme">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">{tM('dashboardThemes')}</h2>
          <p className="hint-text">{tM('dashboardThemesHint')}</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {THEMES.map((theme) => {
            const isActive = theme.id === active.id;
            return (
              <form key={theme.id} action={setThemeAction}>
                <input type="hidden" name="theme" value={theme.id} />
                <button
                  type="submit"
                  aria-pressed={isActive}
                  data-theme-card={theme.id}
                  className={`w-full overflow-hidden rounded-xl border text-start transition ${
                    isActive ? 'border-primary ring-2 ring-primary/40' : 'hover:border-primary/50'
                  }`}
                >
                  <span className="block" style={{ backgroundColor: theme.menu.bg }}>
                    <span className="flex items-center justify-between px-2.5 pt-2">
                      <span className="h-2 w-10 rounded-full" style={{ backgroundColor: theme.menu.fg }} />
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: theme.menu.primary }} />
                    </span>
                    <span className="mt-2 block px-2.5">
                      <span className="block rounded-md px-2 py-1.5" style={{ backgroundColor: theme.menu.card }}>
                        <span className="block h-1.5 w-12 rounded-full" style={{ backgroundColor: theme.menu.fg, opacity: 0.85 }} />
                        <span className="mt-1 block h-1 w-8 rounded-full" style={{ backgroundColor: theme.menu.primary }} />
                      </span>
                    </span>
                    <span className="mt-2 flex gap-1 px-2.5 pb-2">
                      <span className="h-2 flex-1 rounded-sm" style={{ backgroundColor: theme.menu.muted, opacity: 0.6 }} />
                      <span className="h-2 w-6 rounded-sm" style={{ backgroundColor: theme.menu.primary }} />
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2 bg-card px-2.5 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">{locale === 'en' ? theme.nameEn : theme.nameAr}</span>
                      <span className="mt-1 flex gap-1">
                        {[theme.app.bg, theme.app.card, theme.app.primary, theme.app.fg].map((color) => (
                          <span key={color} className="h-2.5 w-2.5 rounded-full border" style={{ backgroundColor: color }} />
                        ))}
                      </span>
                    </span>
                    {isActive ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
                  </span>
                </button>
              </form>
            );
          })}
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        {links.map((link) => (
          <Link key={link.href} href={link.href} className="rounded-xl border bg-card p-4 transition hover:border-primary/50">
            <p className="text-sm font-semibold">{link.title}</p>
            <p className="hint-text mt-1">{link.hint}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
