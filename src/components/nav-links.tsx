'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  CalendarCheck,
  ChevronDown,
  ClipboardList,
  CreditCard,
  Gift,
  Globe,
  Hourglass,
  LayoutDashboard,
  Link2,
  Mail,
  Megaphone,
  Palette,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  UserRound,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const ICONS = {
  dashboard: LayoutDashboard,
  cashier: CreditCard,
  customers: Users,
  programs: Gift,
  menu: UtensilsCrossed,
  items: ClipboardList,
  orders: ReceiptText,
  calendar: CalendarCheck,
  branches: Store,
  staff: UserRound,
  settings: Settings,
  admin: ShieldCheck,
  links: Link2,
  merchants: Building2,
  brand: Palette,
  log: ScrollText,
  alerts: Bell,
  messages: Megaphone,
  digest: Mail,
  billing: Wallet,
  trial: Hourglass,
  globe: Globe,
} as const;

export type NavIcon = keyof typeof ICONS;
export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
}
export interface NavSection {
  key: string;
  label: string;
  icon: NavIcon;
  href: string;
  items: NavItem[];
}

function useActiveHref(sections: NavSection[]) {
  const pathname = usePathname();
  const all = sections.flatMap((section) => section.items);
  return all
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/**
 * The sidebar: six primary entries, and any extra screen tucked inside its
 * parent as an expandable submenu so the list stays short and scannable.
 */
export function NavLinks({ sections, variant = 'sidebar' }: { sections: NavSection[]; variant?: 'sidebar' | 'mobile' }) {
  const activeHref = useActiveHref(sections);
  const activeSection = sections.find((section) => section.items.some((item) => item.href === activeHref))?.key;
  const [open, setOpen] = useState<Record<string, boolean>>(activeSection ? { [activeSection]: true } : {});

  useEffect(() => {
    if (activeSection) setOpen((value) => (value[activeSection] ? value : { ...value, [activeSection]: true }));
  }, [activeSection]);

  if (variant === 'mobile') {
    return (
      <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
        {sections.map((section) => {
          const active = section.items.some((item) => item.href === activeHref);
          return (
            <Link
              key={section.key}
              href={section.href}
              className={cn(
                'whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium',
                active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
              )}
            >
              {section.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <ul className="space-y-0.5">
      {sections.map((section) => {
        const Icon = ICONS[section.icon];
        const active = section.items.some((item) => item.href === activeHref);
        const expanded = Boolean(open[section.key]);
        const single = section.items.length <= 1;

        if (single) {
          return (
            <li key={section.key}>
              <Link
                href={section.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-9 items-center gap-2.5 rounded-lg px-3 text-[13px] transition-colors',
                  active ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.8} />
                <span className="truncate">{section.label}</span>
              </Link>
            </li>
          );
        }

        return (
          <li key={section.key}>
            <button
              type="button"
              onClick={() => setOpen((value) => ({ ...value, [section.key]: !expanded }))}
              aria-expanded={expanded}
              className={cn(
                'flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-[13px] transition-colors',
                active ? 'font-semibold text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.8} />
              <span className="flex-1 truncate text-start">{section.label}</span>
              <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', expanded && 'rotate-180')} />
            </button>
            {expanded ? (
              <ul className="mt-0.5 space-y-0.5 border-s border-border/70 ps-2">
                {section.items.map((item) => {
                  const ChildIcon = ICONS[item.icon];
                  const childActive = item.href === activeHref;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={childActive ? 'page' : undefined}
                        className={cn(
                          'flex h-8 items-center gap-2 rounded-lg px-2.5 text-[12.5px] transition-colors',
                          childActive
                            ? 'bg-primary/10 font-semibold text-primary'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        )}
                      >
                        <ChildIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
