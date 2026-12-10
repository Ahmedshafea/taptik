import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Download, FileSpreadsheet, Plus, QrCode } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { listBranches, listMenu, menuUrlFor } from '@/lib/repo';
import { AddSectionForm, MenuEditor } from './menu-editor';
import { MenuTabs } from './tabs';

export const dynamic = 'force-dynamic';

export default async function MenuPage() {
  const { merchant } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('menu');

  const [sections, branches] = await Promise.all([listMenu(merchant.id), listBranches(merchant.id)]);
  const urls = new Map<string, string>();
  for (const branch of branches) urls.set(branch.id, await menuUrlFor(branch.menu_slug));

  const itemCount = sections.reduce((total, section) => total + section.items.length, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <p className="text-xs text-muted-foreground">{t('summary', { sections: sections.length, items: itemCount })}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <MenuTabs />
        <div className="flex items-center gap-2">
          <Link
            href="/menu/import"
            data-testid="menu-import"
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {t('importExcel')}
          </Link>
          <a
            href="/menu/export"
            data-testid="menu-export"
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted"
          >
            <Download className="h-4 w-4" />
            {t('exportCsv')}
          </a>
          <Link
            href="/menu/qr"
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted"
          >
            <QrCode className="h-4 w-4" />
            {t('qrCodes')}
          </Link>
          <Link
            href="/menu/items"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            {t('manageItems')}
          </Link>
        </div>
      </div>


      <MenuEditor sections={sections} />

      <AddSectionForm />
    </div>
  );
}
