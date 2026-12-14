import { getTranslations } from 'next-intl/server';
import { offerInLine } from '@/lib/offer-label';
import { formatDateTime, formatMoney } from '@/lib/format';
import type { Order } from '@/lib/types';
import { PrintAuto } from './print-auto';
import { ReceiptPageSize } from './receipt-page-size';

/**
 * One order as a till receipt, sized for a receipt printer (58 or 80 mm).
 * Used by the cashier's receipt and by the guest's "print the receipt".
 * The page margin is 0 so the browser prints no date, title or address
 * around it; the receipt keeps its own small margin.
 */
export async function OrderReceipt({
  order,
  locale,
  width,
  timezone,
  autoPrint = false,
}: {
  order: Order;
  locale: 'ar' | 'en';
  width: '58mm' | '80mm';
  timezone: string;
  autoPrint?: boolean;
}) {
  const t = await getTranslations('receipt');
  const currency = order.currency ?? 'EGP';
  const money = (value: number) => formatMoney(value, currency, locale);
  const subtotal = order.items.reduce((sum, item) => sum + item.unit_price * item.qty, 0);

  return (
    <main
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      className="receipt mx-auto bg-white px-[3mm] py-[4mm] text-black"
      style={{ width }}
      data-testid="receipt"
    >
      <ReceiptPageSize width={width} />
      {autoPrint ? <PrintAuto /> : null}
      <style>{`
        /* on a phone or computer screen the slip is shown larger, to be read; printing keeps the paper size */
        @media screen {
          .receipt { width: min(calc((100vw - 24px) / 1.35), 22rem) !important; zoom: 1.35; margin-top: 8px !important; }
        }
        @media print {
          html, body { background: #fff !important; margin: 0 !important; }
          @page { margin: 0; }
          .receipt { width: ${width} !important; margin: 0 !important; }
        }
      `}</style>

      <h1 className="text-center text-sm font-extrabold">{order.merchant_name}</h1>
      <p className="mt-0.5 text-center text-[11px]">{[order.branch_name, order.branch_address].filter(Boolean).join(' · ')}</p>

      <div className="mt-2 border-y border-dashed border-black/60 py-1 text-[11px]">
        <p className="flex items-center justify-between font-bold">
          <span>{t('order', { n: order.order_number })}</span>
          <span className="font-normal">{formatDateTime(order.created_at, locale, timezone)}</span>
        </p>
        <p>
          {order.mode === 'pickup'
            ? t('pickup')
            : order.mode === 'delivery'
              ? t('delivery')
              : t('table', { n: order.table_label ?? '—' })}
        </p>
        {order.mode === 'delivery' ? (
          <>
            {order.customer_name ? <p className="font-bold">{order.customer_name}</p> : null}
            {order.customer_phone ? <p dir="ltr" className="text-end">{order.customer_phone}</p> : null}
            {order.delivery_address ? <p>{order.delivery_address}</p> : null}
          </>
        ) : null}
      </div>

      <table className="mt-1 w-full text-[11px]">
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td className="py-0.5 align-top">
                {locale === 'en' && item.name_en ? item.name_en : item.name_ar}
                {item.components ? <span className="block text-[10px]" data-testid="receipt-components">{item.components}</span> : null}
                {item.options && item.options.length > 0 ? (
                  <span className="block text-[10px]">{item.options.map((option) => option.option_name).join(' · ')}</span>
                ) : null}
                {item.discount ? (
                  <span className="block text-[10px]" data-testid="receipt-discount">
                    {item.is_gift ? t('giftFrom', { offer: item.offer_name ?? '' }) : t('lineDiscount', { offer: offerInLine(item.offer_name), amount: money(item.discount * item.qty) })}
                  </span>
                ) : null}
              </td>
              <td dir="ltr" className="whitespace-nowrap px-1 py-0.5 text-center align-top">×{item.qty}</td>
              <td className="whitespace-nowrap py-0.5 text-end align-top">{money(item.unit_price * item.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {order.service_amount > 0 || order.tax_amount > 0 ? (
        <div className="mt-1 space-y-0.5 border-t border-dashed border-black/60 pt-1 text-[11px]" data-testid="receipt-charges">
          {!order.charges_included ? (
            <p className="flex items-center justify-between">
              <span>{t('subtotal')}</span>
              <span>{money(subtotal)}</span>
            </p>
          ) : null}
          {order.service_amount > 0 ? (
            <p className="flex items-center justify-between">
              <span>{t(order.charges_included ? 'includedService' : 'service', { rate: order.service_rate })}</span>
              <span>{money(order.service_amount)}</span>
            </p>
          ) : null}
          {order.tax_amount > 0 ? (
            <p className="flex items-center justify-between">
              <span>{t(order.charges_included ? 'includedTax' : 'tax', { rate: order.tax_rate })}</span>
              <span>{money(order.tax_amount)}</span>
            </p>
          ) : null}
        </div>
      ) : null}
      {order.order_discount ? (
        <p className="mt-1 flex items-center justify-between border-t border-dashed border-black/60 pt-1 text-[11px]" data-testid="receipt-order-discount">
          <span>{t('orderDiscount', { name: offerInLine(order.order_offer_name) })}</span>
          <span>-{money(order.order_discount)}</span>
        </p>
      ) : null}
      {order.reward_discount && order.reward_status !== 'released' ? (
        <p className="mt-1 flex items-center justify-between border-t border-dashed border-black/60 pt-1 text-[11px]" data-testid="receipt-reward">
          <span>{t('rewardLine', { title: order.reward_title ?? '' })}</span>
          <span>-{money(order.reward_discount)}</span>
        </p>
      ) : null}
      {order.delivery_fee > 0 || order.delivery_waived ? (
        <p className="mt-1 flex items-center justify-between border-t border-dashed border-black/60 pt-1 text-[11px]">
          <span>{t('deliveryFee')}</span>
          <span>{order.delivery_waived ? `${t('freeDelivery', { name: order.order_offer_name ?? '' })} ` : ''}{money(order.delivery_fee)}</span>
        </p>
      ) : null}
      <p className="mt-1 flex items-center justify-between border-t border-black pt-1.5 text-sm font-extrabold">
        <span>{t('total')}</span>
        <span>{money(order.total)}</span>
      </p>
      {order.paid_at ? (
        <p className="mt-0.5 text-[11px] font-bold" data-testid="receipt-paid">
          {t(order.payment_method === 'card' ? 'paidCard' : 'paidCash')}
        </p>
      ) : null}
      {order.note ? (
        <p className="mt-1 text-[10px]">
          {t('note')}: {order.note}
        </p>
      ) : null}
      <p className="mt-3 border-t border-dashed border-black/60 pt-2 text-center text-[10px]">{t('thanks')}</p>
    </main>
  );
}
