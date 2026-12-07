'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/** Sections and items are two pages now; this is the tab strip between them. */
export function MenuTabs() {
  const t = useTranslations('menu');
  const pathname = usePathname();
  const tabs = [
    { href: '/menu', label: t('menuTab') },
    { href: '/menu/items', label: t('itemsTab') },
  ];

  return (
    <nav className="flex gap-1 rounded-xl border border-border bg-card p-1">
      {tabs.map((tab) => {
        const active = tab.href === '/menu' ? pathname === '/menu' : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
