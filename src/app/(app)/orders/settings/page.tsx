import { ZonesEditor } from './zones-editor';
import { getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { hasFeature } from '@/lib/billing/entitlements';
import { getAppSettings } from '@/lib/repo';
import { saveCashierSettingsAction, saveOrderSettingsAction } from '../../settings/store-actions';
import { CashierTestTools } from './test-tools';

export const dynamic = 'force-dynamic';

/**
 * Everything about taking orders in one place: whether guests can order and
 * call the waiter, delivery and its fee, VAT and service, and how the cashier
 * screen sounds, numbers and prints.
 */
export default async function OrderSettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { merchant } = await requireRole(['owner']);
  const t = await getTranslations('menuSettings');
  const tCashier = await getTranslations('cashierSettings');
  const tNav = await getTranslations('nav');
  const saved = (await searchParams).saved === '1';
  const { menu, cashier } = await getAppSettings(merchant.id);
  const canOrder = await hasFeature(merchant.id, 'orders');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{tNav('orderSettings')}</h1>
          <p className="page-subtitle">{t('orderSettingsSubtitle')}</p>
        </div>
        {saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>

      <section id="ordering" className="rounded-xl border bg-card p-4" data-testid="orders-settings">
        <h2 className="text-base font-semibold">{t('ordersTitle')}</h2>
        {canOrder ? (
          <form action={saveOrderSettingsAction} className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="grid gap-2 md:col-span-2 md:grid-cols-3">
            {([
              ['ordersEnabled', menu.ordersEnabled],
              ['waiterCall', menu.waiterCall],
              ['deliveryEnabled', menu.deliveryEnabled],
            ] as const).map(([key, value]) => (
              <label key={key} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                <span>{t(key)}</span>
                <input type="checkbox" name={key} defaultChecked={value} className="h-4 w-4 accent-[hsl(var(--primary))]" />
              </label>
            ))}
          </div>
          <label className="field">
            <span className="text-sm font-medium">{t('deliveryFee')}</span>
            <input name="deliveryFee" type="number" min={0} step="0.5" defaultValue={menu.deliveryFee} className="input" dir="ltr" />
            <span className="hint-text">{t('deliveryFeeHint')}</span>
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('deliveryMin')}</span>
            <input name="deliveryMin" type="number" min={0} step="1" defaultValue={menu.deliveryMin || ''} placeholder="0" className="input" dir="ltr" />
            <span className="hint-text">{t('deliveryMinHint')}</span>
          </label>
          <ZonesEditor zones={menu.deliveryZones} currency={merchant.currency} />
          <label className="field md:col-span-2">
            <span className="text-sm font-medium">{t('deliveryArea')}</span>
            <input name="deliveryArea" maxLength={160} defaultValue={menu.deliveryArea} placeholder={t('deliveryAreaPlaceholder')} className="input" />
            <span className="hint-text">{t('deliveryAreaHint')}</span>
          </label>
          <div className="grid gap-3 rounded-lg border border-dashed p-3 md:col-span-2 md:grid-cols-2" data-testid="charges-settings">
            <p className="text-sm font-semibold md:col-span-2">{t('chargesTitle')}</p>
            <label className="field">
              <span className="text-sm font-medium">{t('taxRate')}</span>
              <input name="taxRate" type="number" min={0} max={30} step="0.5" defaultValue={menu.taxRate || ''} placeholder="0" className="input" dir="ltr" />
              <span className="hint-text">{t('taxRateHint')}</span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('serviceRate')}</span>
              <input name="serviceRate" type="number" min={0} max={30} step="0.5" defaultValue={menu.serviceRate || ''} placeholder="0" className="input" dir="ltr" />
              <span className="hint-text">{t('serviceRateHint')}</span>
            </label>
            <label className="field md:col-span-2">
              <span className="text-sm font-medium">{t('chargesMode')}</span>
              <select name="chargesIncluded" defaultValue={menu.chargesIncluded ? 'included' : 'extra'} className="input">
                <option value="extra">{t('chargesExclusive')}</option>
                <option value="included">{t('chargesIncludedOption')}</option>
              </select>
              <span className="hint-text">{t('chargesModeHint')}</span>
            </label>
          </div>
            <fieldset className="space-y-1.5 md:col-span-2" data-testid="offers-on">
              <legend className="text-sm font-medium">{t('offersOnTitle')}</legend>
              {(['order', 'bill'] as const).map((value) => (
                <label key={value} className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input type="radio" name="offersOn" value={value} defaultChecked={(value === 'bill') === Boolean(menu.offersOnBill)} className="mt-1" />
                  <span>
                    <span className="block font-semibold">{t(value === 'bill' ? 'offersOnBill' : 'offersOnOrder')}</span>
                    <span className="text-xs text-muted-foreground">{t(value === 'bill' ? 'offersOnBillHint' : 'offersOnOrderHint')}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm md:col-span-2" data-testid="rewards-at-order">
              <input type="hidden" name="rewardsAtOrderShown" value="1" />
              <input type="checkbox" name="rewardsAtOrder" defaultChecked={menu.rewardsAtOrder !== false} className="mt-1" />
              <span>
                <span className="block font-semibold">{t('rewardsAtOrder')}</span>
                <span className="text-xs text-muted-foreground">{t('rewardsAtOrderHint')}</span>
              </span>
            </label>
            <fieldset className="space-y-2 rounded-lg border border-dashed p-3 md:col-span-2" data-testid="whatsapp-orders">
              <legend className="px-1 text-sm font-semibold">{t('waTitle')}</legend>
              <p className="hint-text">{t('waHint')}</p>
              {(['takeaway', 'all', 'off'] as const).map((value) => (
                <label key={value} className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input type="radio" name="whatsappOrders" value={value} defaultChecked={menu.whatsappOrders === value} className="mt-1" />
                  <span className="font-medium">{t(`waMode.${value}`)}</span>
                </label>
              ))}
              <label className="field">
                <span className="text-sm font-medium">{t('waNumber')}</span>
                <input name="whatsappNumber" inputMode="tel" dir="ltr" maxLength={24} defaultValue={menu.whatsappNumber} placeholder={menu.socials.whatsapp || merchant.phone || '01012345678'} className="input" />
                <span className="hint-text">{menu.socials.whatsapp ? t('waNumberHintContact', { n: menu.socials.whatsapp }) : t('waNumberHintOwner', { n: merchant.phone ?? '' })}</span>
              </label>
            </fieldset>
            <div className="flex justify-end md:col-span-2">
              <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{t('save')}</button>
            </div>
          </form>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            {t('ordersLocked')}{' '}
            <a href="/billing" className="font-semibold text-primary underline-offset-2 hover:underline">{t('ordersLockedCta')}</a>
          </p>
        )}
      </section>

      <form id="cashier" action={saveCashierSettingsAction} className="rounded-xl border bg-card p-4" data-testid="cashier-settings">
        <h2 className="text-base font-semibold">{t('cashierScreenTitle')}</h2>
        <p className="hint-text mb-3 mt-1">{tCashier('subtitle')}</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            {([
              ['sound', cashier.sound],
              ['autoAccept', cashier.autoAccept],
            ] as const).map(([key, value]) => (
              <label key={key} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                <span>{tCashier(key)}</span>
                <input type="checkbox" name={key} defaultChecked={value} className="h-4 w-4 accent-[hsl(var(--primary))]" />
              </label>
            ))}
          </div>
          <label className="field">
            <span className="text-sm font-medium">{tCashier('numbering')}</span>
            <select name="numbering" defaultValue={cashier.numbering} className="input">
              <option value="continuous">{tCashier('numberingContinuous')}</option>
              <option value="daily">{tCashier('numberingDaily')}</option>
            </select>
          </label>
          <label className="field">
            <span className="text-sm font-medium">{tCashier('printing')}</span>
            <select name="printing" defaultValue={cashier.printing} className="input">
              <option value="none">{tCashier('printingNone')}</option>
              <option value="80mm">{tCashier('printing80')}</option>
              <option value="58mm">{tCashier('printing58')}</option>
            </select>
          </label>
          <label className="field">
            <span className="text-sm font-medium">{tCashier('currency')}</span>
            <select name="currencyDisplay" defaultValue={cashier.currencyDisplay} className="input">
              <option value="symbol">{tCashier('currencySymbol', { example: formatMoney(84, merchant.currency, 'ar') })}</option>
              <option value="code">{tCashier('currencyCode', { example: formatMoney(84, merchant.currency, 'en') })}</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{tCashier('save')}</button>
        </div>
      </form>

      <div className="rounded-xl border bg-card p-4" data-testid="cashier-test">
        <p className="text-sm font-medium">{tCashier('testTitle')}</p>
        <p className="hint-text">{tCashier('testHint')}</p>
        <CashierTestTools labels={{ sound: tCashier('testSound'), print: tCashier('testPrint') }} />
      </div>
    </div>
  );
}
