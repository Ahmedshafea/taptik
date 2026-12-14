'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Building2, Hourglass, LayoutDashboard, Menu as MenuIcon, ReceiptText, UtensilsCrossed, Wallet, X } from 'lucide-react';
import { NavLinks, type NavSection } from '@/components/nav-links';
import { cn } from '@/lib/utils';

/**
 * Phone navigation: a fixed bottom bar with the four screens a shop owner opens
 * all day, and a full drawer behind "More" for everything else.
 */
export function MobileNav({
  sections,
  adminSections,
  tabs,
  labels,
  account,
}: {
  sections: NavSection[];
  adminSections: NavSection[];
  /** the platform console's own bottom tabs; null = the shop's tabs */
  tabs?: { href: string; label: string; icon: 'dashboard' | 'merchants' | 'trial' | 'billing' }[] | null;
  labels: { home: string; orders: string; menu: string; more: string; account: string; signOut: string };
  account: { name: string; role: string };
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  const TAB_ICONS = { dashboard: LayoutDashboard, merchants: Building2, trial: Hourglass, billing: Wallet };
  const items = tabs
    ? tabs.map((tab) => ({ href: tab.href, label: tab.label, Icon: TAB_ICONS[tab.icon] }))
    : [
        { href: '/dashboard', label: labels.home, Icon: LayoutDashboard },
        { href: '/orders', label: labels.orders, Icon: ReceiptText },
        { href: '/menu', label: labels.menu, Icon: UtensilsCrossed },
      ];
  // "/admin-console" is the console's home: it is active only on itself, not on every admin screen
  const tabActive = (href: string) => (href === '/admin-console' ? pathname === href : isActive(href));

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="flex items-stretch">
          {items.map(({ href, label, Icon }) => (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={tabActive(href) ? 'page' : undefined}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-1 text-[11px]',
                  tabActive(href) ? 'font-semibold text-primary' : 'text-muted-foreground'
                )}
              >
                <Icon className="h-5 w-5" strokeWidth={1.8} />
                {label}
              </Link>
            </li>
          ))}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              className="flex h-14 w-full flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground"
            >
              <MenuIcon className="h-5 w-5" strokeWidth={1.8} />
              {labels.more}
            </button>
          </li>
        </ul>
      </nav>

      {open ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 end-0 flex w-[86%] max-w-xs flex-col bg-background shadow-xl">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-border/60 px-4">
              <span className="text-sm font-semibold">{labels.more}</span>
              <button type="button" onClick={() => setOpen(false)} aria-label={labels.more} className="rounded-md p-1.5 hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              className="flex-1 overflow-y-auto px-2 py-3"
              // close on a link only: a tap on a section's arrow opens its list and keeps the drawer
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('a')) setOpen(false);
              }}
            >
              <NavLinks sections={sections} />
              {adminSections.length > 0 ? (
                <div className="mt-3 border-t border-border/60 pt-2">
                  <NavLinks sections={adminSections} />
                </div>
              ) : null}
            </div>
            <div className="shrink-0 border-t border-border/60 p-3">
              <p className="truncate text-[13px] font-medium">{account.name}</p>
              <p className="mb-2 text-[11px] text-muted-foreground">{account.role}</p>
              <form action="/api/logout" method="post">
                <button type="submit" className="w-full rounded-md border border-border px-3 py-2 text-xs font-medium hover:bg-muted">
                  {labels.signOut}
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
