import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Download, ExternalLink, QrCode } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { listBranchTables, listBranches, menuUrlFor } from '@/lib/repo';
import { CopyButton } from '@/components/copy-button';

export const dynamic = 'force-dynamic';

/** The QR codes live on their own screen so the menu page stays about the menu. */
export default async function MenuQrPage() {
  const { merchant } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('menu');
  const tCommon = await getTranslations('common');
  const branches = await listBranches(merchant.id);
  const urls = new Map<string, string>();
  for (const branch of branches) urls.set(branch.id, await menuUrlFor(branch.menu_slug));
  const branchTables = await Promise.all(
    branches.map(async (branch) => ({
      branch,
      tables: branch.menu_slug ? await listBranchTables(merchant.id, branch.id) : [],
    }))
  );
  const withTables = branchTables.filter((entry) => entry.tables.length > 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('branchQrTitle')}</h1>
        <p className="page-subtitle">{t('branchQrHint')}</p>
      </div>

      {withTables.length > 0 ? (
        <section className="rounded-2xl border border-border bg-card p-4" data-testid="table-qr">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">{t('tableQrTitle')}</h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t('tableQrHint')}</p>
          <Link href="/settings/menu#tables" className="mt-2 inline-flex rounded-lg border px-2.5 py-1 text-xs font-medium">
            {t('addTables')}
          </Link>
          <div className="mt-3 space-y-3">
            {withTables.map(({ branch, tables }) => (
              <div key={branch.id}>
                <p className="text-xs font-medium text-muted-foreground">{branch.name}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {tables.map((table) => {
                    const url = `${urls.get(branch.id) ?? ''}?table=${encodeURIComponent(table.label)}`;
                    return (
                      <a
                        key={table.id}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 rounded-xl border border-border/70 p-2"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/qr?text=${encodeURIComponent(url)}&size=160&margin=1`}
                          alt=""
                          className="h-12 w-12 rounded-md border border-border/60 bg-white p-0.5"
                        />
                        <span className="text-xs font-semibold">{t('tableLabel', { n: table.label })}</span>
                      </a>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">{t('branchQrTitle')}</h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{t('branchQrHint')}</p>

        {branches.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t('noBranches')}</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {branches.map((branch) => {
              const url = urls.get(branch.id) ?? '';
              return (
                <div key={branch.id} className="flex items-center gap-3 rounded-xl border border-border/70 p-3">
                  {branch.is_active && branch.menu_slug ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/qr?text=${encodeURIComponent(url)}&size=200&margin=1`}
                      alt=""
                      className="h-16 w-16 shrink-0 rounded-lg border border-border/60 bg-white p-1"
                    />
                  ) : (
                    <span className="grid h-16 w-16 shrink-0 place-items-center rounded-lg bg-muted text-[11px] text-muted-foreground">
                      {t('branchStopped')}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{branch.name}</p>
                    <p dir="ltr" className="truncate text-[11px] text-muted-foreground">
                      {url}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <CopyButton value={url} />
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {tCommon('open')}
                      </a>
                      <a
                        href={`/api/qr?text=${encodeURIComponent(url)}&size=900&margin=2&download=menu-${branch.menu_slug ?? 'branch'}.png`}
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {t('downloadQr')}
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
