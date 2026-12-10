import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireApp } from '@/lib/auth';
import { getAppSettings, getOrderById } from '@/lib/repo';
import { formatDateTime, formatMoney } from '@/lib/format';
import { PrintAuto } from '@/components/print-auto';

export const dynamic = 'force-dynamic';

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ auto?: string }>;
}) {
  const { id } = await params;
  const { staff, merchant } = await requireApp();
  const order = await getOrderById(staff.merchant_id, id);
  if (!order) notFound();

  const { cashier } = await getAppSettings(merchant.id);
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('receipt');
  const width = cashier.printing === '58mm' ? '58mm' : '80mm';
  const auto = (await searchParams).auto === '1';
  const currency = order.currency ?? 'SAR';
  const subtotal = order.items.reduce((sum, item) => sum + item.unit_price * item.qty, 0);

  return (
    <main className="mx-auto bg-white p-4 text-black print:p-0" style={{ width }} data-testid="receipt">
      {auto ? <PrintAuto /> : null}
      <style>{`@media print { body { background: #fff; } @page { size: ${width} auto; margin: 4mm; } }`}</style>

      <h1 className="text-center text-sm font-extrabold">{order.merchant_name}</h1>
      <p className="mt-0.5 text-center text-[11px]">{order.branch_name}</p>
      <p className="mt-2 flex items-center justify-between text-[11px]">
        <span>{t('order', { n: order.order_number })}</span>
        <span>{formatDateTime(order.created_at, locale, merchant.timezone)}</span>
      </p>
      <p className="text-[11px]">
        {order.mode === 'pickup'
          ? t('pickup')
          : order.mode === 'delivery'
            ? t('delivery')
            : t('table', { n: order.table_label ?? '—' })}
      </p>
      {order.mode === 'delivery' ? (
        <div className="mt-1 text-[11px]">
          {order.customer_name ? <p className="font-bold">{order.customer_name}</p> : null}
          {order.customer_phone ? <p dir="ltr" className="text-end">{order.customer_phone}</p> : null}
          {order.delivery_address ? <p>{order.delivery_address}</p> : null}
        </div>
      ) : null}

      <table className="mt-2 w-full text-[11px]">
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td className="py-0.5 align-top">
                {locale === 'en' && item.name_en ? item.name_en : item.name_ar}
                {item.options && item.options.length > 0 ? (
                  <span className="block text-[10px]">{item.options.map((option) => option.option_name).join(' · ')}</span>
                ) : null}
              </td>
              <td className="py-0.5 text-center align-top">×{item.qty}</td>
              <td className="py-0.5 text-end align-top">{formatMoney(item.unit_price * item.qty, order.currency ?? 'SAR', locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {order.service_amount > 0 || order.tax_amount > 0 ? (
        <div className="mt-2 space-y-0.5 border-t border-black/30 pt-1 text-[11px]" data-testid="receipt-charges">
          {!order.charges_included ? (
            <p className="flex items-center justify-between">
              <span>{t('subtotal')}</span>
              <span>{formatMoney(subtotal, currency, locale)}</span>
            </p>
          ) : null}
          {order.service_amount > 0 ? (
            <p className="flex items-center justify-between">
              <span>{t(order.charges_included ? 'includedService' : 'service', { rate: order.service_rate })}</span>
              <span>{formatMoney(order.service_amount, currency, locale)}</span>
            </p>
          ) : null}
          {order.tax_amount > 0 ? (
            <p className="flex items-center justify-between">
              <span>{t(order.charges_included ? 'includedTax' : 'tax', { rate: order.tax_rate })}</span>
              <span>{formatMoney(order.tax_amount, currency, locale)}</span>
            </p>
          ) : null}
        </div>
      ) : null}
      {order.delivery_fee > 0 ? (
        <p className="mt-2 flex items-center justify-between border-t border-black/30 pt-1 text-[11px]">
          <span>{t('deliveryFee')}</span>
          <span>{formatMoney(order.delivery_fee, order.currency ?? 'SAR', locale)}</span>
        </p>
      ) : null}
      <p className="mt-2 flex items-center justify-between border-t border-black/30 pt-2 text-xs font-bold">
        <span>{t('total')}</span>
        <span>{formatMoney(order.total, order.currency ?? 'SAR', locale)}</span>
      </p>
      {order.note ? <p className="mt-1 text-[10px]">{t('note')}: {order.note}</p> : null}
      <p className="mt-3 text-center text-[10px]">{t('thanks')}</p>
    </main>
  );
}
