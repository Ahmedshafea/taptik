import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getAppSettings, getPublicOrder } from '@/lib/repo';
import { OrderReceipt } from '@/components/order-receipt';

export const dynamic = 'force-dynamic';

export const metadata = { robots: { index: false, follow: false } };

/**
 * The guest's own order as a till receipt: the "print the receipt" button on the
 * order page opens it and the print dialog comes up. The tracking token in the
 * address is the only key, as on the order page itself.
 */
export default async function GuestReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ auto?: string }>;
}) {
  const { slug, token } = await params;
  const order = await getPublicOrder(slug, token);
  if (!order) notFound();

  const { cashier } = await getAppSettings(order.merchant_id);
  return (
    <OrderReceipt
      order={order}
      locale={(await getLocale()) === 'en' ? 'en' : 'ar'}
      width={cashier.printing === '58mm' ? '58mm' : '80mm'}
      timezone={order.merchant_timezone ?? 'Africa/Cairo'}
      autoPrint={(await searchParams).auto === '1'}
    />
  );
}
