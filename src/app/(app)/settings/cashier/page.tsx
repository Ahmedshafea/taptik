import { getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { getAppSettings } from '@/lib/repo';
import { saveCashierSettingsAction } from '../store-actions';
import { CashierTestTools } from './test-tools';

export const dynamic = 'force-dynamic';

export default async function CashierSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('cashierSettings');
  const saved = (await searchParams).saved === '1';
  const { cashier } = await getAppSettings(merchant.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>

      <form action={saveCashierSettingsAction} className="rounded-xl border bg-card p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            {([
              ['sound', cashier.sound],
              ['autoAccept', cashier.autoAccept],
            ] as const).map(([key, value]) => (
              <label key={key} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                <span>{t(key)}</span>
                <input type="checkbox" name={key} defaultChecked={value} className="h-4 w-4 accent-[hsl(var(--primary))]" />
              </label>
            ))}
          </div>
          <label className="field">
            <span className="text-sm font-medium">{t('numbering')}</span>
            <select name="numbering" defaultValue={cashier.numbering} className="input">
              <option value="continuous">{t('numberingContinuous')}</option>
              <option value="daily">{t('numberingDaily')}</option>
            </select>
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('printing')}</span>
            <select name="printing" defaultValue={cashier.printing} className="input">
              <option value="none">{t('printingNone')}</option>
              <option value="80mm">{t('printing80')}</option>
              <option value="58mm">{t('printing58')}</option>
            </select>
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('currency')}</span>
            <select name="currencyDisplay" defaultValue={cashier.currencyDisplay} className="input">
              <option value="symbol">{t('currencySymbol', { example: formatMoney(84, merchant.currency, 'ar') })}</option>
              <option value="code">{t('currencyCode', { example: formatMoney(84, merchant.currency, 'en') })}</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{t('save')}</button>
        </div>
      </form>

      <div className="rounded-xl border bg-card p-4" data-testid="cashier-test">
        <p className="text-sm font-medium">{t('testTitle')}</p>
        <p className="hint-text">{t('testHint')}</p>
        <CashierTestTools labels={{ sound: t('testSound'), print: t('testPrint') }} />
      </div>
    </div>
  );
}
