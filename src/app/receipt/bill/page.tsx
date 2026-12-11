import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireApp } from '@/lib/auth';
import { billLines, getAppSettings, getTableBill } from '@/lib/repo';
import { formatDateTime, formatMoney } from '@/lib/format';
import { PrintAuto } from '@/components/print-auto';
import { ReceiptPageSize } from '@/components/receipt-page-size';

export const dynamic = 'force-dynamic';

/** A table's whole bill on the receipt printer, before the guests pay. */
export default async function TableBillReceiptPage({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string; table?: string; auto?: string }>;
}) {
  const query = await searchParams;
  const { staff, merchant } = await requireApp();
  const branchScope = staff.role === 'cashier' ? staff.branch_id ?? '__no_branch__' : null;
  const bill = await getTableBill(staff.merchant_id, String(query.branch ?? ''), String(query.table ?? ''), branchScope);
  if (!bill) notFound();

  const { cashier } = await getAppSettings(merchant.id);
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('receipt');
  const tBills = await getTranslations('tableBills');
  const width = cashier.printing === '58mm' ? '58mm' : '80mm';
  const currency = bill.orders[0]?.currency ?? merchant.currency;
  const money = (value: number) => formatMoney(value, currency, locale);

  return (
    <main className="receipt mx-auto bg-white px-[3mm] py-[4mm] text-black" style={{ width }} data-testid="bill-receipt">
      <ReceiptPageSize width={width} />
      {query.auto === '1' ? <PrintAuto /> : null}
      <style>{`@media print { html, body { background: #fff !important; margin: 0 !important; } @page { margin: 0; } .receipt { width: ${width} !important; margin: 0 !important; } }`}</style>

      <h1 className="text-center text-sm font-extrabold">{merchant.name}</h1>
      <p className="mt-0.5 text-center text-[11px]">{bill.branch_name}</p>
      <p className="mt-2 flex items-center justify-between text-[11px] font-bold">
        <span>{t('billTitle', { label: bill.table_label })}</span>
        <span className="font-normal">{formatDateTime(new Date().toISOString(), locale, merchant.timezone)}</span>
      </p>
      <p className="text-[10px]">{t('billOrders', { list: bill.orders.map((order) => order.order_number).join('، ') })}</p>

      <table className="mt-2 w-full text-[11px]">
        <tbody>
          {billLines(bill).map((line, index) => (
            <tr key={index}>
              <td className="py-0.5 align-top">
                {locale === 'en' && line.name_en ? line.name_en : line.name_ar}
                {line.options ? <span className="block text-[10px]">{line.options}</span> : null}
              </td>
              <td className="py-0.5 text-center align-top">×{line.qty}</td>
              <td className="py-0.5 text-end align-top">{money(line.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {bill.included ? (
        <p className="mt-2 border-t border-black/30 pt-1 text-[10px]">{tBills('includedCharges')}</p>
      ) : bill.service > 0 || bill.tax > 0 ? (
        <div className="mt-2 space-y-0.5 border-t border-black/30 pt-1 text-[11px]">
          <p className="flex justify-between"><span>{t('subtotal')}</span><span>{money(bill.subtotal)}</span></p>
          {bill.service > 0 ? <p className="flex justify-between"><span>{tBills('service')}</span><span>{money(bill.service)}</span></p> : null}
          {bill.tax > 0 ? <p className="flex justify-between"><span>{tBills('tax')}</span><span>{money(bill.tax)}</span></p> : null}
        </div>
      ) : null}
      {bill.offer && bill.offer.discount > 0 ? (
        <p className="mt-1 flex justify-between text-[11px]" data-testid="bill-receipt-offer">
          <span>{tBills('offerDiscount', { name: bill.offer.name })}</span>
          <span>-{money(bill.offer.discount)}</span>
        </p>
      ) : null}
      {bill.offer?.gift_name ? (
        <p className="mt-1 text-[11px]">{tBills('offerGiftReceipt', { item: bill.offer.gift_name, name: bill.offer.name })}</p>
      ) : null}
      <p className="mt-2 flex items-center justify-between border-t border-black/30 pt-2 text-xs font-bold">
        <span>{t('total')}</span>
        <span>{money(bill.total)}</span>
      </p>
      <p className="mt-3 text-center text-[10px]">{t('thanks')}</p>
    </main>
  );
}
