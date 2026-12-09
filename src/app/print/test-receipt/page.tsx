import { getTranslations } from 'next-intl/server';
import { requireApp } from '@/lib/auth';
import { getAppSettings } from '@/lib/repo';
import { formatMoney } from '@/lib/format';
import { PrintAuto } from '@/components/print-auto';

export const dynamic = 'force-dynamic';

/** A receipt that costs nothing: the same paper and the same width, no real order. */
export default async function TestReceiptPage({ searchParams }: { searchParams: Promise<{ auto?: string }> }) {
  const { merchant } = await requireApp();
  const { cashier } = await getAppSettings(merchant.id);
  const t = await getTranslations('receipt');
  const width = cashier.printing === '58mm' ? '58mm' : '80mm';
  const auto = (await searchParams).auto === '1';
  const money = (value: number) => formatMoney(value, merchant.currency, cashier.currencyDisplay === 'code' ? 'en' : 'ar');

  const lines = [
    { name: t('testItemA'), qty: 1, price: 25 },
    { name: t('testItemB'), qty: 2, price: 15 },
  ];
  const total = lines.reduce((sum, line) => sum + line.price * line.qty, 0);

  return (
    <main className="mx-auto bg-white p-4 text-black print:p-0" style={{ width }} data-testid="test-receipt">
      {auto ? <PrintAuto /> : null}
      <style>{`@media print { body { background: #fff; } @page { size: ${width} auto; margin: 4mm; } }`}</style>
      <h1 className="text-center text-sm font-extrabold">{merchant.name}</h1>
      <p className="mt-0.5 text-center text-[11px]">{t('testTitle')}</p>
      <p className="mt-2 flex items-center justify-between text-[11px]">
        <span>{t('testTable')}</span>
        <span>{new Date().toLocaleString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}</span>
      </p>
      <table className="mt-2 w-full text-[11px]">
        <tbody>
          {lines.map((line) => (
            <tr key={line.name}>
              <td className="py-0.5 align-top">
                {line.qty} × {line.name}
              </td>
              <td className="py-0.5 text-end align-top">{money(line.price * line.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 flex items-center justify-between border-t pt-1 text-[12px] font-extrabold">
        <span>{t('total')}</span>
        <span>{money(total)}</span>
      </p>
      <p className="mt-3 text-center text-[10px] leading-relaxed">{t('testNote')}</p>
    </main>
  );
}
