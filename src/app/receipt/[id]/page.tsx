import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { requireApp } from '@/lib/auth';
import { getAppSettings, getOrderById } from '@/lib/repo';
import { OrderReceipt } from '@/components/order-receipt';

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
  return (
    <OrderReceipt
      order={order}
      locale={(await getLocale()) === 'en' ? 'en' : 'ar'}
      width={cashier.printing === '58mm' ? '58mm' : '80mm'}
      timezone={merchant.timezone}
      autoPrint={(await searchParams).auto === '1'}
    />
  );
}
