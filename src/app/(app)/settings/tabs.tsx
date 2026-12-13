'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/** The owner's settings in one strip: the shop's details, the dashboard colours, the plan. */
export function SettingsTabs() {
  const t = useTranslations('settings');
  const pathname = usePathname();
  const tabs = [
    { href: '/settings', label: t('tabDetails') },
    { href: '/settings/theme', label: t('tabTheme') },
    { href: '/settings/emails', label: t('tabEmails') },
    { href: '/billing', label: t('tabBilling') },
  ];
  return (
    <nav className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1" data-testid="settings-tabs">
      {tabs.map((tab) => {
        const active = tab.href === '/settings' ? pathname === '/settings' : pathname.startsWith(tab.href);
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
