import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { listBranchOptions, listLog, listStaffOptions, logTotals, parseLogFilters } from '@/lib/insights';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';
import { ReverseButton } from '@/components/reverse-button';

export const dynamic = 'force-dynamic';
const SHOW = 200;

export default async function LogPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { merchant } = await requireRole(['owner', 'manager']);
  const planLock = await featureBlockReason(merchant.id, 'loyalty');
  if (planLock) return <PlanLocked feature="loyalty" reason={planLock} />;
  const t = await getTranslations('log');
  const tErrors = await getTranslations('errors');
  const locale = await getLocale();

  const staff = await listStaffOptions(merchant.id);
  const branches = await listBranchOptions(merchant.id);
  const filters = parseLogFilters(sp);
  if (!staff.some((s) => s.id === filters.staffId)) filters.staffId = '';
  if (!branches.some((b) => b.id === filters.branchId)) filters.branchId = '';

  const rows = await listLog(merchant.id, merchant.timezone, filters);
  const totals = logTotals(rows);

  const query = new URLSearchParams();
  if (filters.staffId) query.set('staff', filters.staffId);
  if (filters.branchId) query.set('branch', filters.branchId);
  if (filters.from) query.set('from', filters.from);
  if (filters.to) query.set('to', filters.to);
  if (filters.result) query.set('result', filters.result);
  const back = `/log${query.toString() ? `?${query.toString()}` : ''}`;
  const exportHref = `/log/export${query.toString() ? `?${query.toString()}` : ''}`;
  const selectClass = 'mt-1 block h-9 rounded-md border bg-background px-2 text-sm text-foreground';
  const typeLabel = (type: string) => {
    const known = ['earn', 'redeem', 'adjust', 'refund', 'expire'];
    return known.includes(type) ? t(`types.${type}` as never) : type;
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>
      {sp.msg === 'reversed' ? <p data-testid="reverse-msg" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{t('reversed')}</p> : null}
      {sp.msg === 'reversed_short' ? <p data-testid="reverse-msg" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{t('reversedShort')}</p> : null}
      {sp.msg === 'reverse_failed' ? <p data-testid="reverse-msg" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{t('reverseFailed')}</p> : null}
      {sp.msg === 'plan_feature' ? <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{t('exportPlan')}</p> : null}
      {sp.msg === 'subscription_blocked' ? <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{t('exportBlocked')}</p> : null}

      <form action="/log" className="flex flex-wrap items-end gap-3" data-testid="log-filters">
        <label className="text-xs text-muted-foreground">
          {t('cashier')}
          <select name="staff" defaultValue={filters.staffId} className={selectClass}>
            <option value="">{t('allCashiers')}</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">
          {t('branch')}
          <select name="branch" defaultValue={filters.branchId} className={selectClass}>
            <option value="">{t('all')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted-foreground">
          {t('from')}
          <input type="date" name="from" defaultValue={filters.from} className={selectClass} />
        </label>
        <label className="text-xs text-muted-foreground">
          {t('to')}
          <input type="date" name="to" defaultValue={filters.to} className={selectClass} />
        </label>
        <label className="text-xs text-muted-foreground">
          {t('result')}
          <select name="result" defaultValue={filters.result} className={selectClass}>
            <option value="">{t('all')}</option>
            <option value="ok">{t('ok')}</option>
            <option value="rejected">{t('rejected')}</option>
          </select>
        </label>
        <Button type="submit" size="sm" variant="outline">
          {t('applyFilters')}
        </Button>
        <Button asChild size="sm">
          <a href={exportHref} data-testid="csv-export">
            {t('export')}
          </a>
        </Button>
      </form>

      <p data-testid="log-summary" className="num text-xs text-muted-foreground">
        {t('summary', {
          rows: formatNumber(totals.rows),
          ok: formatNumber(totals.ok),
          rejected: formatNumber(totals.rejected),
          amount: formatMoney(totals.amount, merchant.currency, locale),
          stamps: formatNumber(totals.stamps),
          points: formatNumber(totals.points),
        })}
      </p>
      {rows.length > SHOW ? <p className="text-xs text-muted-foreground">{t('showing', { n: SHOW })}</p> : null}

      <Card>
        <CardContent className="overflow-x-auto px-0 pt-2">
          {rows.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <>
            <ul className="divide-y sm:hidden" data-testid="log-cards">
              {rows.slice(0, SHOW).map((r) => (
                <li key={`m-${r.result}-${r.id}`} className="px-4 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold">{r.customer_name ?? '—'}</span>
                    <span className="num shrink-0 font-semibold">{r.amount ? formatMoney(r.amount, merchant.currency, locale) : '—'}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <Badge variant={r.result === 'ok' ? 'success' : 'destructive'}>{typeLabel(r.type)}</Badge>
                    <span>{formatDateTime(r.at, locale, merchant.timezone)}</span>
                    {r.staff_name ? <span>· {r.staff_name}</span> : null}
                    {r.stamps || r.points ? (
                      <span dir="ltr" className="num">· {r.stamps ? `${r.stamps > 0 ? '+' : ''}${r.stamps}` : `${r.points! > 0 ? '+' : ''}${r.points}`}</span>
                    ) : null}
                  </div>
                  {r.reason ? <p className="mt-1 text-xs text-red-700">{tErrors(r.reason as never)}</p> : null}
                  {r.note ? <p className="mt-1 text-xs text-muted-foreground">{r.note}</p> : null}
                  {r.reversible ? <div className="mt-1"><ReverseButton id={r.id} back={back} /></div> : null}
                </li>
              ))}
            </ul>
            <div className="hidden sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('time')}</TableHead>
                  <TableHead>{t('type')}</TableHead>
                  <TableHead>{t('cashier')}</TableHead>
                  <TableHead>{t('customer')}</TableHead>
                  <TableHead>{t('amount')}</TableHead>
                  <TableHead>{t('stamps')}/{t('points')}</TableHead>
                  <TableHead>{t('reasonCol')}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, SHOW).map((r) => (
                  <TableRow key={`${r.result}-${r.id}`} data-result={r.result}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(r.at, locale, merchant.timezone)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.result === 'ok' ? 'success' : 'destructive'}>{typeLabel(r.type)}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.staff_name ?? '—'}
                      {r.branch_name ? <span className="text-muted-foreground"> · {r.branch_name}</span> : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.customer_name ?? '—'}
                      {r.card_number ? (
                        <span dir="ltr" className="num text-muted-foreground"> · {r.card_number}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="num">{r.amount ? formatMoney(r.amount, merchant.currency, locale) : '—'}</TableCell>
                    <TableCell dir="ltr" className="num text-xs">
                      {r.stamps ? `${r.stamps > 0 ? '+' : ''}${r.stamps}` : r.points ? `${r.points > 0 ? '+' : ''}${r.points}` : '—'}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.reason ? <span className="text-red-700">{tErrors(r.reason as never)}</span> : <span className="text-muted-foreground">{r.note ?? ''}</span>}
                    </TableCell>
                    <TableCell data-testid={r.reversible ? 'log-reversible' : undefined}>
                      {r.reversible ? <ReverseButton id={r.id} back={back} /> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
