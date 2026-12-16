import { isPlatformConsole } from '@/lib/platform';
import { getLocale, getTranslations } from 'next-intl/server';
import LocaleSwitcher from '@/components/locale-switcher';
import { MobileNav } from '@/components/mobile-nav';
import { AccountMenu } from '@/components/account-menu';
import { countNewOrders, listOpenWaiterCalls } from '@/lib/repo';
import { NotificationBell } from '@/components/notification-bell';
import { NavLinks, type NavItem, type NavSection } from '@/components/nav-links';
import { ProductMark } from '@/components/product-mark';
import { productName } from '@/lib/product';
import type { Merchant, Staff } from '@/lib/types';
import { pushConfigured } from '@/lib/push';
import { walletLive } from '@/lib/wallet/config';

type RoleItem = NavItem & { roles: string[] };

export default async function AppShell({
  children,
  staff,
  merchant,
}: {
  children: React.ReactNode;
  staff: Staff;
  merchant: Merchant;
}) {
  const t = await getTranslations('nav');
  const tRoles = await getTranslations('roles');
  const tCommon = await getTranslations('common');
  const locale = await getLocale();
  const appName = await productName(locale);
  const consoleOnly = isPlatformConsole(merchant);
  const tOrders = await getTranslations('orders');
  const bellBranch = staff.role === 'cashier' ? staff.branch_id : null;
  // the bell counts what needs someone now: orders not started and open calls
  const bellCount = consoleOnly
    ? 0
    : (await countNewOrders(merchant.id, bellBranch)) + (await listOpenWaiterCalls(merchant.id, bellBranch)).length;
  const bellLabels = {
    title: tOrders('bellTitle'),
    open: tOrders('bellOpen'),
    empty: tOrders('bellEmpty'),
    calls: tOrders('bellCalls'),
    newOrders: tOrders('bellNewOrders'),
    all: tOrders('bellAll'),
    more: tOrders.raw('bellMore') as string,
    done: tOrders('waiterDone'),
    openBill: tOrders('openBill'),
    waiterTable: tOrders.raw('waiterTable') as string,
    billRequest: tOrders.raw('billRequest') as string,
    orderNumber: tOrders.raw('orderNumber') as string,
    table: tOrders.raw('table') as string,
    pickup: tOrders('pickup'),
    delivery: tOrders('delivery'),
    time: { now: tOrders('justNow'), minutes: tOrders('minutesAgo'), late: tOrders('late'), hours: tOrders('hoursAgo'), days: tOrders.raw('daysAgo') as string },
  };

  const all: RoleItem[] = [
    { href: '/dashboard', label: t('dashboard'), icon: 'dashboard', roles: ['owner', 'manager'] },
    { href: '/reports', label: t('reports'), icon: 'digest', roles: ['owner', 'manager'] },
    { href: '/orders', label: t('orders'), icon: 'orders', roles: ['owner', 'manager', 'cashier'] },
    { href: '/orders/floor', label: t('floor'), icon: 'orders', roles: ['owner', 'manager', 'cashier'] },
    { href: '/orders/tables', label: t('tableBills'), icon: 'orders', roles: ['owner', 'manager', 'cashier'] },
    { href: '/bookings', label: t('bookings'), icon: 'calendar', roles: ['owner', 'manager', 'cashier'] },
    { href: '/cashier', label: t('cashier'), icon: 'cashier', roles: ['owner', 'manager', 'cashier'] },
    { href: '/log', label: t('log'), icon: 'log', roles: ['owner', 'manager'] },
    { href: '/menu', label: t('menuFull'), icon: 'menu', roles: ['owner', 'manager'] },
    { href: '/menu/items', label: t('items'), icon: 'items', roles: ['owner', 'manager'] },
    { href: '/menu/addons', label: t('addons'), icon: 'items', roles: ['owner', 'manager'] },
    { href: '/menu/offers', label: t('offers'), icon: 'programs', roles: ['owner', 'manager'] },
    { href: '/menu/meals', label: t('meals'), icon: 'items', roles: ['owner', 'manager'] },
    { href: '/menu/design', label: t('menuDesign'), icon: 'menu', roles: ['owner'] },
    { href: '/menu/details', label: t('menuDetails'), icon: 'menu', roles: ['owner'] },
    { href: '/menu/qr', label: t('menuLinks'), icon: 'links', roles: ['owner', 'manager'] },
    { href: '/branches', label: t('branches'), icon: 'branches', roles: ['owner', 'manager'] },
    { href: '/staff', label: t('staff'), icon: 'staff', roles: ['owner', 'manager'] },
    { href: '/programs', label: t('programs'), icon: 'programs', roles: ['owner', 'manager'] },
    { href: '/customers', label: t('customers'), icon: 'customers', roles: ['owner', 'manager'] },
    { href: '/alerts', label: t('alerts'), icon: 'alerts', roles: ['owner', 'manager'] },
    { href: '/messages', label: t('messages'), icon: 'messages', roles: ['owner', 'manager'] },
    { href: '/digest', label: t('digest'), icon: 'digest', roles: ['owner', 'manager'] },
    { href: '/settings/theme', label: t('dashboardTheme'), icon: 'settings', roles: ['owner'] },
    { href: '/settings/emails', label: t('emailSettings'), icon: 'digest', roles: ['owner'] },
    { href: '/billing', label: t('billing'), icon: 'billing', roles: ['owner'] },
    { href: '/settings', label: t('shopDetails'), icon: 'settings', roles: ['owner'] },
    { href: '/orders/settings', label: t('orderSettings'), icon: 'settings', roles: ['owner'] },
    { href: '/support', label: t('support'), icon: 'messages', roles: ['owner', 'manager'] },
  ];

  // wallet messages make sense only once Google Wallet is set up on the platform
  const walletReady = (await walletLive()) || pushConfigured();
  const pick = (hrefs: string[]): NavItem[] =>
    hrefs
      .filter((href) => href !== '/messages' || walletReady)
      .map((href) => all.find((item) => item.href === href))
      .filter((item): item is RoleItem => Boolean(item) && item!.roles.includes(staff.role))
      .map(({ href, label, icon }) => ({ href, label, icon }));

  // Six primary entries; the extra screens live inside their parent's submenu.
  const sections: NavSection[] = (
    [
      { key: 'home', label: t('dashboard'), icon: 'dashboard', href: '/dashboard', hrefs: ['/dashboard', '/reports'] },
      { key: 'orders', label: t('orders'), icon: 'orders', href: '/orders', hrefs: ['/orders', '/orders/floor', '/orders/tables', '/bookings', '/orders/settings'] },
      { key: 'menu', label: t('menu'), icon: 'menu', href: '/menu', hrefs: ['/menu', '/menu/items', '/menu/addons', '/menu/offers', '/menu/meals', '/menu/design', '/menu/details', '/menu/qr'] },
      { key: 'branches', label: t('branches'), icon: 'branches', href: '/branches', hrefs: ['/branches'] },
      { key: 'team', label: t('staff'), icon: 'staff', href: '/staff', hrefs: ['/staff'] },
      {
        key: 'loyalty',
        label: t('loyaltyAddon'),
        icon: 'programs',
        href: '/cashier',
        hrefs: ['/cashier', '/customers', '/programs', '/log'],
      },
      {
        key: 'settings',
        label: t('settings'),
        icon: 'settings',
        href: '/settings',
        hrefs: ['/settings', '/settings/theme', '/settings/emails', '/orders/settings', '/billing', '/alerts', '/messages', '/digest', '/support'],
      },
    ] as const
  )
    .map((section) => {
      const items = pick([...section.hrefs]);
      return {
        key: section.key,
        label: section.label,
        icon: section.icon,
        href: items.some((item) => item.href === section.href) ? section.href : items[0]?.href ?? section.href,
        items,
      };
    })
    .filter((section) => !consoleOnly && section.items.length > 0) as NavSection[];

  // the platform console has its own menu: no shop screens in it
  const adminItems: NavItem[] = staff.is_platform_admin
    ? [
        { href: '/admin-console', label: t('adminHome'), icon: 'dashboard' },
        { href: '/admin-console/merchants', label: t('adminMerchants'), icon: 'merchants' },
        { href: '/admin-console/support', label: t('adminSupport'), icon: 'messages' },
        { href: '/admin-console/usage', label: t('adminUsage'), icon: 'dashboard' },
        { href: '/admin-console/trial', label: t('adminTrial'), icon: 'trial' },
        { href: '/admin-console/plans', label: t('adminPlans'), icon: 'billing' },
        { href: '/admin-console/pay-requests', label: t('adminPayRequests'), icon: 'billing' },
        { href: '/admin-console/payments', label: t('adminPayments'), icon: 'log' },
        { href: '/admin-console/landing', label: t('adminLanding'), icon: 'globe' },
        { href: '/admin-console/settings', label: t('adminSettings'), icon: 'settings' },
        { href: '/admin-console/audit', label: t('adminAudit'), icon: 'log' },
      ].filter((item) => staff.admin_role === 'full' || !['/admin-console/plans', '/admin-console/landing'].includes(item.href)) as NavItem[]
    : [];

  const adminSections: NavSection[] = adminItems.map((item) => ({ key: `admin:${item.href}`, label: item.label, icon: item.icon, href: item.href, items: [item] }));
  const adminTabs = consoleOnly
    ? [
        { href: '/admin-console', label: t('adminHome'), icon: 'dashboard' as const },
        { href: '/admin-console/merchants', label: t('adminMerchantsShort'), icon: 'merchants' as const },
        { href: '/admin-console/trial', label: t('adminTrialShort'), icon: 'trial' as const },
        staff.admin_role === 'full'
          ? { href: '/admin-console/plans', label: t('adminPlans'), icon: 'billing' as const }
          : { href: '/admin-console/audit', label: t('adminAudit'), icon: 'billing' as const },
      ]
    : null;

  return (
    <div className="flex min-h-screen bg-muted/30 print:bg-white">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-e bg-background print:hidden md:flex">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/60 px-4">
          <ProductMark locale={locale} className="h-8 w-8 text-sm" />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold">{merchant.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{appName}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3">
          <NavLinks sections={sections} />

          {adminSections.length > 0 ? (
            <div className={consoleOnly ? '' : 'mt-3 border-t border-border/60 pt-2'}>
              {consoleOnly ? null : (
                <p className="px-3 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground/80">{t('admin')}</p>
              )}
              <NavLinks sections={adminSections} />
            </div>
          ) : null}
        </nav>

        <div className="shrink-0 border-t border-border/60 p-3">
          <p className="truncate text-[13px] font-medium">{staff.full_name ?? staff.email}</p>
          <p className="mb-2 text-[11px] text-muted-foreground">
            {consoleOnly ? t(staff.admin_role === 'support' ? 'adminRoleSupport' : 'adminRoleFull') : tRoles(staff.role)}
            {staff.is_platform_admin && !consoleOnly ? ' · admin' : ''}
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border/60 bg-background px-4 print:hidden">
          <div className="flex items-center gap-2 md:hidden">
            <ProductMark locale={locale} className="h-7 w-7 text-xs" />
            <span className="truncate text-sm font-semibold">{merchant.name}</span>
          </div>
          <div className="flex items-center gap-2">
            {consoleOnly ? null : <NotificationBell initialCount={bellCount} labels={bellLabels} />}
            <LocaleSwitcher />
            <AccountMenu
              name={staff.full_name ?? staff.email}
              role={consoleOnly ? t(staff.admin_role === 'support' ? 'adminRoleSupport' : 'adminRoleFull') : tRoles(staff.role)}
              settingsLabel={t('settings')}
              signOutLabel={tCommon('signOut')}
              sessionsLabel={t('sessions')}
              labels={{ account: t('account') }}
            />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-5 pb-20 md:px-6 md:py-6 md:pb-6">
          {/* the owner's WhatsApp: how the platform reaches them about the subscription */}
          {!consoleOnly && staff.role === 'owner' && !merchant.phone?.trim() ? (
            <a href="/settings" className="mb-4 block rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 hover:border-amber-400" data-testid="phone-missing">
              {t('phoneMissing')}
            </a>
          ) : null}
          {children}
        </main>
      </div>

      <MobileNav
        sections={sections}
        adminSections={adminSections}
        tabs={adminTabs}
        labels={{
          home: t('dashboard'),
          orders: t('orders'),
          menu: t('menu'),
          more: tCommon('more'),
          account: t('account'),
          signOut: tCommon('signOut'),
        }}
        account={{ name: staff.full_name ?? staff.email, role: consoleOnly ? t(staff.admin_role === 'support' ? 'adminRoleSupport' : 'adminRoleFull') : tRoles(staff.role) }}
      />
    </div>
  );
}
