'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/**
 * Everything about the guests' menu in one strip: what is on it (sections,
 * items), how it looks, what it says, and the links and QR codes that open it.
 * The look and the details are the owner's to change.
 */
export function MenuTabs({ isOwner = false }: { isOwner?: boolean }) {
  const t = useTranslations('menu');
  const pathname = usePathname();
  const tabs = [
    { href: '/menu', label: t('menuTab') },
    { href: '/menu/items', label: t('itemsTab') },
    { href: '/menu/addons', label: t('addonsTab') },
    { href: '/menu/offers', label: t('offersTab') },
    { href: '/menu/meals', label: t('mealsTab') },
    ...(isOwner
      ? [
          { href: '/menu/design', label: t('designTab') },
          { href: '/menu/details', label: t('detailsTab') },
        ]
      : []),
    { href: '/menu/qr', label: t('linksTab') },
  ];

  return (
    <nav className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1" data-testid="menu-tabs">
      {tabs.map((tab) => {
        const active = tab.href === '/menu' ? pathname === '/menu' : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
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
