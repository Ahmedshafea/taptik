import { notFound } from 'next/navigation';
import { tableLink } from '@/lib/table-link';
import { getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { isBrandColor } from '@/lib/brand';
import { listBranchTables, listBranches, menuUrlFor } from '@/lib/repo';
import { PrintButton } from './print-button';

export const dynamic = 'force-dynamic';

/**
 * Print sheet: one card per table (or one menu card) on A4, six to a page.
 * Opened in its own tab, outside the dashboard layout, so only the cards print.
 */
export default async function PrintQrPage({ searchParams }: { searchParams: Promise<{ branch?: string; menu?: string }> }) {
  const { merchant } = await requireRole(['owner', 'manager']);
  const query = await searchParams;
  const t = await getTranslations('menu');
  const branches = (await listBranches(merchant.id)).filter((branch) => branch.is_active && branch.menu_slug);
  const chosen = query.branch ? branches.filter((branch) => branch.id === query.branch) : branches;
  if (chosen.length === 0) notFound();
  const color = isBrandColor(merchant.brand_color) ? merchant.brand_color : '#0d7c72';

  type Card = { key: string; url: string; big: string; branch: string };
  const cards: Card[] = [];
  for (const branch of chosen) {
    const url = await menuUrlFor(branch.menu_slug);
    if (query.menu) {
      // a few copies of the menu card for the counter, the door, the window
      for (let copy = 0; copy < 6; copy += 1) cards.push({ key: `${branch.id}-menu-${copy}`, url, big: t('printMenuWord'), branch: branch.name });
      continue;
    }
    for (const table of await listBranchTables(merchant.id, branch.id)) {
      cards.push({ key: table.id, url: await tableLink(url, branch.id, table.label), big: table.label, branch: branch.name });
    }
  }

  return (
    <div className="min-h-screen bg-muted/40 print:bg-white">
      <style>{`@page { size: A4; margin: 10mm; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } @media print { .no-print { display: none !important; } }`}</style>
      <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-background px-5 py-3">
        <p className="text-sm text-muted-foreground">{t('printHint', { n: cards.length })}</p>
        <PrintButton label={t('printNow')} />
      </div>
      <div className="mx-auto grid max-w-[190mm] grid-cols-2 gap-[6mm] p-[6mm] print:max-w-none print:p-0">
        {cards.map((card) => (
          <div
            key={card.key}
            className="flex h-[85mm] break-inside-avoid flex-col items-center justify-between rounded-[5mm] border-2 bg-white p-[5mm] text-center"
            style={{ borderColor: color }}
          >
            <div>
              <p className="text-[15pt] font-black leading-tight">{merchant.name}</p>
              <p className="text-[9pt] text-neutral-500">{card.branch}</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/qr?text=${encodeURIComponent(card.url)}&size=600&margin=1`} alt="" className="h-[40mm] w-[40mm]" />
            <div className="flex w-full items-center justify-between gap-2">
              <p className="text-[10pt] font-bold" style={{ color }}>
                {t('scanToOrder')}
              </p>
              <p className="rounded-[3mm] px-[3mm] py-[1mm] text-[16pt] font-black text-white" style={{ backgroundColor: color }}>
                {query.menu ? card.big : t('tableLabel', { n: card.big })}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
