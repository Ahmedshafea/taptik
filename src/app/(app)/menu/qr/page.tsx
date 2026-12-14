import { getTranslations } from 'next-intl/server';
import { tableLink } from '@/lib/table-link';
import { Download, ExternalLink, Printer, QrCode } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { lockKeys } from '@/lib/billing/lock-copy';
import { listBranchTables, listBranches, menuUrlFor } from '@/lib/repo';
import { CopyButton } from '@/components/copy-button';
import { setTableCountAction } from './actions';
import { saveMenuSlugAction, saveTablesAction } from '../../settings/store-actions';
import { isLegacySlug } from '@/lib/slug';
import { MenuTabs } from '../tabs';

export const dynamic = 'force-dynamic';

function qrSrc(url: string, size: number, download?: string) {
  return `/api/qr?text=${encodeURIComponent(url)}&size=${size}&margin=2${download ? `&download=${encodeURIComponent(download)}` : ''}`;
}

/** Menu QR and one QR per table, per branch, ready to download or print. */
export default async function MenuQrPage({ searchParams }: { searchParams: Promise<{ saved?: string; tablesError?: string; slugError?: string }> }) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const isOwner = staff.role === 'owner';
  const query = await searchParams;
  const tS = await getTranslations('menuSettings');
  const slugError = query.slugError === 'taken' ? 'taken' : query.slugError === 'invalid' ? 'invalid' : null;
  const t = await getTranslations('menu');
  // the locked-table note says exactly what the orders screen says
  const tPlanLock = await getTranslations('planLock');
  const tCommon = await getTranslations('common');
  const branches = await listBranches(merchant.id);
  // a QR per table only matters when guests order from the table
  // the same check the orders screen uses, so both say the same thing
  const ordersLock = await featureBlockReason(merchant.id, 'orders');
  const canOrder = !ordersLock;
  const rows = await Promise.all(
    branches.map(async (branch) => {
      const url = await menuUrlFor(branch.menu_slug);
      const list = branch.menu_slug ? await listBranchTables(merchant.id, branch.id) : [];
      // each table's QR carries its signed key (table-link.ts), so it can join that table's open order
      const tables = await Promise.all(list.map(async (table) => ({ ...table, link: await tableLink(url, branch.id, table.label) })));
      return { branch, url, tables };
    })
  );
  // the owner can rename the tables (the QR cards above use these names)
  const branchTables = isOwner && canOrder ? await Promise.all(branches.map(async (branch) => ({ branch, tables: await listBranchTables(merchant.id, branch.id) }))) : [];
  const button = 'inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium hover:bg-accent';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('linksTitle')}</h1>
          <p className="page-subtitle">{t('qrPageHint')}</p>
        </div>
        {canOrder && rows.some((row) => row.tables.length > 0) ? (
          <a href="/print/qr" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
            <Printer className="h-4 w-4" />
            {t('printAllTables')}
          </a>
        ) : null}
      </div>
      <MenuTabs isOwner={isOwner} />
      {query.saved ? <p className="text-sm text-primary">{t('saved')}</p> : null}
      {query.tablesError ? <p className="error-text">{query.tablesError === 'limit' ? (await getTranslations('errors'))('plan_table_limit') : t('tableCountError')}</p> : null}

      {branches.length === 0 ? <p className="text-sm text-muted-foreground">{t('noBranches')}</p> : null}

      {isOwner && branches.length > 0 ? (
        <>
          <section id="menu-link" className="rounded-xl border bg-card p-4">
            <h2 className="text-base font-semibold">{tS('menuLink')}</h2>
            <p className="hint-text mt-1">{tS('menuLinkHint')}</p>
            {slugError ? <p className="error-text mt-2">{tS(slugError === 'taken' ? 'slugTaken' : 'slugInvalid')}</p> : null}
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {branches.map((branch) => (
                <form key={branch.id} action={saveMenuSlugAction} className="rounded-lg border p-3">
                  <input type="hidden" name="branchId" value={branch.id} />
                  <p className="text-sm font-medium">{branch.name}</p>
                  {isLegacySlug(branch.menu_slug) ? <p className="mt-1 text-xs text-amber-700">{tS('menuLinkArabic')}</p> : null}
                  <div className="mt-2 flex items-stretch overflow-hidden rounded-md border" dir="ltr">
                    <span className="flex items-center bg-muted px-2 text-xs text-muted-foreground">/m/</span>
                    <input
                      name="slug"
                      required
                      minLength={3}
                      maxLength={40}
                      pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]"
                      defaultValue={isLegacySlug(branch.menu_slug) ? '' : branch.menu_slug ?? ''}
                      placeholder="saber-cafe"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="h-9 min-w-0 flex-1 bg-background px-2 text-sm outline-none"
                    />
                  </div>
                  <div className="mt-2 flex justify-end">
                    <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{tS('save')}</button>
                  </div>
                </form>
              ))}
            </div>
          </section>
        </>
      ) : null}

      {rows.map(({ branch, url, tables }) => {
        const live = branch.is_active && Boolean(branch.menu_slug);
        const numberedCount = tables.filter((table) => /^\d+$/.test(table.label)).length;
        return (
          <section key={branch.id} id={`branch-${branch.id}`} className="scroll-mt-20 rounded-2xl border border-border bg-card p-4" data-testid="branch-qr">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{branch.name}</h2>
              {!live ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t('branchStopped')}</span> : null}
            </div>

            {/* menu QR for the whole branch */}
            <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl border border-border/70 p-3">
              {live ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrSrc(url, 240)} alt="" className="h-24 w-24 shrink-0 rounded-lg border border-border/60 bg-white p-1" />
              ) : (
                <span className="grid h-24 w-24 shrink-0 place-items-center rounded-lg bg-muted" />
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <QrCode className="h-4 w-4 text-primary" />
                  {t('menuQrTitle')}
                </p>
                <p className="text-xs text-muted-foreground">{t('menuQrHint')}</p>
                <p dir="ltr" className="truncate text-[11px] text-muted-foreground">{url}</p>
                {live ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CopyButton value={url} />
                    <a href={url} target="_blank" rel="noreferrer" className={button}>
                      <ExternalLink className="h-3.5 w-3.5" />
                      {tCommon('open')}
                    </a>
                    <a href={qrSrc(url, 1024, `menu-${branch.menu_slug}.png`)} className={button}>
                      <Download className="h-3.5 w-3.5" />
                      {t('downloadQr')}
                    </a>
                    <a href={`/print/qr?branch=${branch.id}&menu=1`} target="_blank" rel="noreferrer" className={button}>
                      <Printer className="h-3.5 w-3.5" />
                      {t('printMenuCard')}
                    </a>
                  </div>
                ) : null}
              </div>
            </div>

            {/* one QR per table */}
            {canOrder ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{t('tableQrTitle')}</p>
                  <p className="text-xs text-muted-foreground">{t('tableQrHint')}</p>
                </div>
                <form action={setTableCountAction} className="flex items-end gap-2">
                  <input type="hidden" name="branchId" value={branch.id} />
                  <label className="field">
                    <span className="text-xs font-medium">{t('tableCount')}</span>
                    <input
                      name="count"
                      type="number"
                      min={0}
                      max={60}
                      dir="ltr"
                      defaultValue={numberedCount || ''}
                      placeholder="12"
                      className="h-9 w-20 rounded-md border bg-background px-2 text-sm"
                    />
                  </label>
                  <button type="submit" className="h-9 rounded-md border px-3 text-xs font-semibold hover:bg-accent">
                    {t('tableCountSave')}
                  </button>
                </form>
              </div>

              {tables.length > 0 && live ? (
                <>
                  <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6" data-testid="table-qr">
                    {tables.map((table, index) => {
                      const tableUrl = table.link;
                      const fileLabel = /^[A-Za-z0-9_-]+$/.test(table.label) ? table.label : String(index + 1);
                      return (
                        <li key={table.id} className="flex flex-col items-center gap-1.5 rounded-xl border border-border/70 p-2 text-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={qrSrc(tableUrl, 240)} alt="" loading="lazy" className="h-24 w-24 rounded-md border border-border/60 bg-white p-0.5" />
                          <span className="text-xs font-semibold">{t('tableLabel', { n: table.label })}</span>
                          <a href={qrSrc(tableUrl, 1024, `table-${fileLabel}-${branch.menu_slug}.png`)} className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
                            <Download className="h-3 w-3" />
                            {t('downloadQr')}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                  <a href={`/print/qr?branch=${branch.id}`} target="_blank" rel="noreferrer" className={`${button} mt-3`}>
                    <Printer className="h-3.5 w-3.5" />
                    {t('printBranchTables')}
                  </a>
                </>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">{t('noTablesYet')}</p>
              )}
            </div>
            ) : (
              <p className="mt-4 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                {tPlanLock(lockKeys(ordersLock, 'orders').title as never)}{' '}
                <a href="/billing" className="font-semibold text-primary hover:underline">{t('tableQrLockedCta')}</a>
              </p>
            )}
          </section>
        );
      })}

      {isOwner && branchTables.length > 0 ? (
        <>
          <section id="tables" className="rounded-xl border bg-card p-4">
            <h2 className="text-base font-semibold">{tS('tables')}</h2>
            <p className="hint-text mt-1">{tS('tablesHint')}</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {branchTables.map(({ branch, tables }) => (
                <form key={branch.id} action={saveTablesAction} className="rounded-lg border p-3">
                  <input type="hidden" name="branchId" value={branch.id} />
                  <p className="text-sm font-medium">{branch.name}</p>
                  <textarea
                    name="tables"
                    rows={3}
                    defaultValue={tables.map((table) => table.label).join('، ')}
                    placeholder={tS('tablesPlaceholder')}
                    className="input mt-2 w-full"
                  />
                  <div className="mt-2 flex justify-end">
                    <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{tS('save')}</button>
                  </div>
                </form>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
