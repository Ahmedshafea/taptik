import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import AppShell from '@/components/app-shell';
import { cookies } from 'next/headers';
import { requireApp, SESSION_COOKIE } from '@/lib/auth';
import { getEntitlement } from '@/lib/billing/entitlements';
import { getPaymobConfig } from '@/lib/billing/paymob';
import { getBillingConfig } from '@/lib/platform-config';
import { getMerchantTheme, getSessionImpersonator } from '@/lib/repo';
import { endImpersonationAction } from './admin-console/merchants/actions';
import { themeCss } from '@/lib/themes';
import { isPlatformConsole } from '@/lib/platform';
import { ContactDetails, LegalLinks } from '@/components/legal-footer';

export const dynamic = 'force-dynamic';

// the dashboard installs as TapTik's own app (the cashier screen has its own)
export const metadata = { manifest: '/app.webmanifest' };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { staff, merchant } = await requireApp();
  const themeId = await getMerchantTheme(merchant.id);

  // subscription notice for owner and manager, computed from the server clock
  let notice: { tone: 'info' | 'warn' | 'bad'; text: string; pay?: boolean } | null = null;
  if (staff.role !== 'cashier' && !isPlatformConsole(merchant)) {
    const t = await getTranslations('billing.banner');
    const ent = await getEntitlement(merchant.id);
    const days = Math.max(0, Math.ceil(ent.msLeft / 86_400_000));
    const graceDays = Math.max(0, Math.ceil(ent.graceMsLeft / 86_400_000));
    if (ent.state === 'pending') {
      // with card payment on, the owner can start the plan himself
      const payOnline = staff.role === 'owner' && (await getPaymobConfig()).mode === 'live';
      notice = payOnline ? { tone: 'warn', text: t('pendingPay'), pay: true } : { tone: 'warn', text: t('pending') };
    }
    else if (ent.state === 'blocked') notice = { tone: 'bad', text: ent.menuOpen ? t('blockedMenu') : t('blocked') };
    else if (ent.state === 'grace') notice = { tone: 'warn', text: t('grace', { n: graceDays }) };
    else if (ent.state === 'trial') notice = { tone: 'info', text: t('trial', { n: days }) };
    // from the first reminder day (7 by default), as the emails
    else if (ent.state === 'active' && days <= Math.max(3, (await getBillingConfig()).reminderDays[0] ?? 3)) notice = { tone: 'info', text: t('renewSoon', { n: days }) };
  }
  // a platform admin signed in as this shop's owner to help
  const helper = await getSessionImpersonator((await cookies()).get(SESSION_COOKIE)?.value ?? '');
  const tone = { info: 'border-sky-200 bg-sky-50 text-sky-900', warn: 'border-amber-300 bg-amber-50 text-amber-900', bad: 'border-red-300 bg-red-50 text-red-900' };

  return (
    <AppShell staff={staff} merchant={merchant}>
      <style dangerouslySetInnerHTML={{ __html: `:root{${themeCss(themeId)}}` }} />
      {helper ? (
        <div data-testid="impersonation-bar" className="sticky top-0 z-40 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-600 p-3 text-sm font-semibold text-white">
          <span>{(await getTranslations('admin'))('impersonatingBar', { shop: merchant.name, admin: helper.admin_email ?? '' })}</span>
          <form action={endImpersonationAction}>
            <button type="submit" className="rounded-md bg-white px-3 py-1 text-xs font-bold text-red-700">
              {(await getTranslations('admin'))('impersonateEnd')}
            </button>
          </form>
        </div>
      ) : null}
      {notice ? (
        <div data-testid="subscription-notice" className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm print:hidden ${tone[notice.tone]}`}>
          <span>{notice.text}</span>
          <Link
            href="/billing"
            data-testid={notice.pay ? 'banner-pay' : undefined}
            className={notice.pay ? 'rounded-md bg-primary px-3 py-1 text-xs font-bold text-primary-foreground' : 'rounded-md border border-current px-2 py-0.5 text-xs'}
          >
            {(await getTranslations('billing.banner'))(notice.pay ? 'payNowCta' : 'cta')}
          </Link>
        </div>
      ) : null}
      {children}
      <footer data-testid="app-legal-footer" className="mt-10 border-t pt-4 text-xs text-muted-foreground print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <LegalLinks />
          <ContactDetails className="text-xs" />
        </div>
      </footer>
    </AppShell>
  );
}
