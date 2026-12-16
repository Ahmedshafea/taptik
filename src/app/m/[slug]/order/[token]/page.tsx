import Link from 'next/link';
import { offerInLine } from '@/lib/offer-label';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { BellRing, Bike, Star, CheckCircle2, Clock, CreditCard, MapPin, Receipt, Sparkles, Utensils, Printer } from 'lucide-react';
import { joinPath } from '@/lib/slug';
import { EXISTING_CARD } from '@/lib/order-card';
import { getOrderRating, getPublicOrder, getPublicMenu } from '@/lib/repo';
import { rateOrderAction } from './rate-action';
import { cancelOrderAction } from './cancel-action';
import { getAppSettings, getMerchantTheme } from '@/lib/repo';
import { brandColorFor, isBrandColor, onBrand } from '@/lib/brand';
import { menuThemeCss, themeById } from '@/lib/themes';
import { formatMoney } from '@/lib/format';
import { merchantTimeZone } from '@/lib/timezone';
import { LiveRefresh } from '@/components/live-refresh';
import { RememberOrder } from '@/components/my-orders';
import { ClearCart } from './clear-cart';
import { getOrderLoyalty } from '@/lib/order-loyalty';
import { GUEST_CANCEL_REASONS, getAppBaseUrl, getMerchant, guestCancelMinutesLeft } from '@/lib/repo';
import { buildWaOrder, waChatLink, waOffered } from '@/lib/whatsapp-order';
import { WhatsAppCard } from './whatsapp-card';

export const dynamic = 'force-dynamic';

const STAGES = ['new', 'preparing', 'ready'] as const;

export default async function OrderStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ waiter?: string; bill?: string; added?: string; split?: string; cancel?: string }>;
}) {
  const { slug, token } = await params;
  const order = await getPublicOrder(slug, token);
  if (!order) notFound();
  const myRating = await getOrderRating(order.id);
  const loyalty = order.status === 'served' ? await getOrderLoyalty(order.merchant_id, order.id) : null;

  const menu = await getPublicMenu(slug);
  const theme = themeById(await getMerchantTheme(order.merchant_id));
  const { menu: menuSettings } = await getAppSettings(order.merchant_id);
  const brand = menu && isBrandColor(menu.merchant.brand_color) ? await brandColorFor(menu.merchant) : theme.menu.primary;
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('publicMenu');
  const tOrders = await getTranslations('orders');
  const tReceipt = await getTranslations('receipt');
  const query = await searchParams;
  const waiterSent = query.waiter === '1';
  const billSent = query.bill === '1';
  // what this page just did: the items went onto this order, or this is a new order
  // while another one of the guest's is already in the kitchen
  const itemsAdded = query.added === '1';
  const anotherInProgress = query.split === '1';

  const status = (['new', 'preparing', 'ready', 'served', 'cancelled'] as const).includes(order.status as never)
    ? (order.status as (typeof STAGES)[number] | 'served' | 'cancelled')
    : 'new';

  const menuItems = new Map((menu?.sections ?? []).flatMap((section) => section.items).map((item) => [item.id, item]));
  const prep = order.items.reduce((max, line) => {
    const minutes = line.item_id ? menuItems.get(line.item_id)?.prep_minutes ?? 0 : 0;
    return Math.max(max, minutes);
  }, 0);
  const ownerPhone = (await getMerchant(order.merchant_id))?.phone ?? '';
  // cancelling: on the page while the order is new and fresh, through the shop after that
  const cancelLeft = guestCancelMinutesLeft(order);
  const shopChat =
    menu && cancelLeft === 0 && (status === 'new' || status === 'preparing')
      ? waChatLink(menuSettings.whatsappNumber, menuSettings.socials.whatsapp, menu.merchant.country, ownerPhone)
      : null;
  const cancelNote = query.cancel === 'done' ? 'done' : query.cancel === 'late' ? 'late' : query.cancel === 'limit' ? 'limit' : null;
  // the copy on WhatsApp is for a fresh order; once the shop is on it there's nothing to send
  const waChat =
    menu && (status === 'new' || status === 'preparing') && waOffered(menuSettings.whatsappOrders, order.mode)
      ? waChatLink(menuSettings.whatsappNumber, menuSettings.socials.whatsapp, menu.merchant.country, ownerPhone)
      : null;
  const waOrder = waChat
    ? buildWaOrder(order, {
        shopName: menu?.merchant.name ?? order.merchant_name ?? '',
        currency: order.currency ?? 'EGP',
        link: `${(await getAppBaseUrl()).replace(/\/$/, '')}/m/${encodeURIComponent(slug)}/order/${encodeURIComponent(token)}`,
      })
    : null;
  const stageIndex = status === 'served' ? STAGES.length : STAGES.indexOf(status as (typeof STAGES)[number]);
  // for delivery, "ready" means it left with the driver and "served" that it arrived
  const stageLabel = (value: string) =>
    order.mode === 'delivery' && value === 'ready'
      ? tOrders('status.outForDelivery')
      : order.mode === 'delivery' && value === 'served'
        ? tOrders('status.delivered')
        : tOrders(`status.${value}` as never);

  return (
    <div className="print-plain" style={{ backgroundColor: theme.menu.bg, minHeight: '100vh' }}>
    <main className="mx-auto w-full max-w-md pb-10 sm:max-w-2xl" style={{ color: theme.menu.fg }}>
      <style dangerouslySetInnerHTML={{ __html: `:root{${menuThemeCss(theme.id)}}` }} />
      <LiveRefresh seconds={12} />
      <ClearCart slug={slug} />

      <header className="px-4 pt-6 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full" style={{ backgroundColor: `${brand}22`, color: brand }}>
          <CheckCircle2 className="h-7 w-7" />
        </span>
        <h1 className="mt-3 text-lg font-extrabold">{itemsAdded ? t('orderUpdated') : t('orderPlaced')}</h1>
        <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>
          {itemsAdded ? t('orderUpdatedHint') : t('orderPlacedHint')}
        </p>
        <p className="mt-3 text-sm font-bold" style={{ color: brand }}>{t('orderNumber', { n: order.order_number })}</p>
      </header>

      {itemsAdded ? (
        <div
          className="no-print mx-4 mt-4 rounded-2xl border p-3"
          style={{ backgroundColor: theme.menu.card, borderColor: brand }}
          data-testid="order-items-added"
        >
          <p className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4" style={{ color: brand }} />
            {t('itemsAdded')}
          </p>
          <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>{t('itemsAddedHint', { n: order.order_number })}</p>
        </div>
      ) : null}

      {anotherInProgress ? (
        <div
          className="no-print mx-4 mt-4 rounded-2xl border p-3"
          style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}
          data-testid="order-in-progress"
        >
          <p className="flex items-center gap-2 text-sm font-bold">
            <Clock className="h-4 w-4" style={{ color: brand }} />
            {t('otherOrderInProgress')}
          </p>
          <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>{t('otherOrderInProgressHint')}</p>
        </div>
      ) : null}

      {waChat && waOrder ? <WhatsAppCard order={waOrder} chat={waChat} labels={{ send: t('waSend'), hint: t('waSendHint') }} /> : null}

      {/* on paper this is the invoice head: which shop, which order */}
      <div className="print-only mx-4 mt-4">
        <p className="text-base font-extrabold">{menu?.merchant.name}</p>
        <p className="text-xs">{[menu?.branch.name, menu?.branch.address].filter(Boolean).join(' · ')}</p>
        <p className="mt-1 text-xs font-semibold">
          {t('invoiceTitle')} · {t('orderNumber', { n: order.order_number })}
        </p>
      </div>

      <div className="mx-4 mt-5 rounded-2xl border p-4" style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}>
        <ol className="no-print flex items-center gap-1 text-[11px] font-semibold">
          {STAGES.map((stage, index) => {
            const done = stageIndex >= index;
            return (
              <li key={stage} className="flex flex-1 items-center gap-1">
                <span
                  className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px]"
                  style={done ? { backgroundColor: brand, color: onBrand(brand) } : { backgroundColor: theme.menu.accent, color: theme.menu.muted }}
                >
                  {index + 1}
                </span>
                <span style={{ color: done ? theme.menu.fg : theme.menu.muted }}>{stageLabel(stage)}</span>
              </li>
            );
          })}
        </ol>

        <div className="mt-3 flex items-center justify-between">
          <span className="rounded-full px-2.5 py-1 text-[11px] font-bold" style={{ backgroundColor: `${brand}22`, color: brand }}>
            {stageLabel(status)}
          </span>
          <span className="flex items-center gap-1 text-[11px]" style={{ color: theme.menu.muted }}>
            <Clock className="h-3.5 w-3.5" />
            {/* the shop's own clock: the server runs in UTC */}
            {new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', numberingSystem: 'latn', timeZone: merchantTimeZone(menu?.merchant) }).format(
              new Date(order.created_at)
            )}
          </span>
        </div>

        {prep > 0 && status !== 'served' && status !== 'cancelled' ? (
          <p className="mt-2 text-xs font-semibold" style={{ color: brand }}>
            {t('readyIn', { n: prep })}
          </p>
        ) : null}

        <p className="mt-3 flex items-center gap-1.5 text-xs" style={{ color: theme.menu.muted }}>
          {order.mode === 'pickup' ? (
            <Receipt className="h-3.5 w-3.5" />
          ) : order.mode === 'delivery' ? (
            <Bike className="h-3.5 w-3.5" />
          ) : (
            <Utensils className="h-3.5 w-3.5" />
          )}
          {order.mode === 'pickup'
            ? t('pickup')
            : order.mode === 'delivery'
              ? t('delivery')
              : t('tableNumber', { n: order.table_label ?? '' })}
        </p>
        {order.mode === 'delivery' && order.delivery_address ? (
          <p className="mt-1 flex items-start gap-1.5 text-xs" style={{ color: theme.menu.muted }}>
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{order.delivery_address}</span>
          </p>
        ) : null}

        <ul className="mt-3" style={{ borderColor: theme.menu.border }}>
          {order.items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-2 border-t py-2 text-sm" style={{ borderColor: theme.menu.border }}>
              <span className="min-w-0 flex-1">
                {locale === 'en' && item.name_en ? item.name_en : item.name_ar}
                <span className="ms-1 text-xs" style={{ color: theme.menu.muted }}>× {item.qty}</span>
                {item.components ? (
                  <span className="mt-0.5 block text-[11px]" style={{ color: theme.menu.muted }}>
                    {item.components}
                  </span>
                ) : null}
                {item.options && item.options.length > 0 ? (
                  <span className="mt-0.5 block text-[11px]" style={{ color: theme.menu.muted }}>
                    {item.options.map((option) => option.option_name).join(' · ')}
                  </span>
                ) : null}
                {item.discount ? (
                  <span className="mt-0.5 block text-[11px] font-semibold text-red-600" data-testid="track-discount">
                    {item.is_gift ? t('giftFrom', { offer: item.offer_name ?? '' }) : t('lineDiscount', { offer: offerInLine(item.offer_name), amount: formatMoney(item.discount * item.qty, order.currency ?? 'EGP', locale) })}
                  </span>
                ) : null}
              </span>
              <span dir="ltr" className="font-semibold">{formatMoney(item.unit_price * item.qty, order.currency ?? 'EGP', locale)}</span>
            </li>
          ))}
        </ul>

        {order.service_amount > 0 || order.tax_amount > 0 ? (
          <div className="mt-3 space-y-1 border-t pt-2 text-xs" style={{ borderColor: theme.menu.border, color: theme.menu.muted }} data-testid="track-charges">
            {order.service_amount > 0 ? (
              <div className="flex items-center justify-between">
                <span>{order.charges_included ? tReceipt('includedService', { rate: order.service_rate }) : t('service', { rate: order.service_rate })}</span>
                <span dir="ltr">{formatMoney(order.service_amount, order.currency ?? 'EGP', locale)}</span>
              </div>
            ) : null}
            {order.tax_amount > 0 ? (
              <div className="flex items-center justify-between">
                <span>{order.charges_included ? tReceipt('includedTax', { rate: order.tax_rate }) : t('tax', { rate: order.tax_rate })}</span>
                <span dir="ltr">{formatMoney(order.tax_amount, order.currency ?? 'EGP', locale)}</span>
              </div>
            ) : null}
          </div>
        ) : null}
        {order.order_discount ? (
          <div className="mt-3 flex items-center justify-between border-t pt-2 text-xs font-semibold text-emerald-700" style={{ borderColor: theme.menu.border }} data-testid="track-order-discount">
            <span>{t('orderDiscountLine', { name: offerInLine(order.order_offer_name) })}</span>
            <span dir="ltr">-{formatMoney(order.order_discount, order.currency ?? 'EGP', locale)}</span>
          </div>
        ) : null}
        {order.reward_discount && order.reward_status !== 'released' ? (
          <div className="mt-3 flex items-center justify-between border-t pt-2 text-xs font-semibold text-violet-700" style={{ borderColor: theme.menu.border }} data-testid="track-reward">
            <span>{t('rewardLine', { title: order.reward_title ?? '' })}</span>
            <span dir="ltr">-{formatMoney(order.reward_discount, order.currency ?? 'EGP', locale)}</span>
          </div>
        ) : null}
        {order.delivery_fee > 0 || order.delivery_waived ? (
          <div className="mt-3 flex items-center justify-between border-t pt-2 text-xs" style={{ borderColor: theme.menu.border, color: theme.menu.muted }} data-testid="track-delivery">
            <span>{t('deliveryFee')}</span>
            {order.delivery_waived && !(order.delivery_fee > 0) ? (
              <span className="font-semibold text-emerald-700">{t('free')}</span>
            ) : (
              <span dir="ltr">{formatMoney(order.delivery_fee, order.currency ?? 'EGP', locale)}</span>
            )}
          </div>
        ) : null}
        <div className="mt-3 flex items-center justify-between border-t pt-3 text-sm font-bold" style={{ borderColor: theme.menu.border }}>
          <span>{t('total')}</span>
          <span dir="ltr">{formatMoney(order.total, order.currency ?? 'EGP', locale)}</span>
        </div>
        <p className="mt-2 text-[11px]" style={{ color: theme.menu.muted }}>
          {order.mode === 'delivery' ? t('payOnDelivery') : t('payAtCounter')}
        </p>

        {loyalty ? (
          <div
            data-testid="order-loyalty"
            className="no-print mt-4 flex items-start gap-2 rounded-xl p-3 text-sm"
            style={{ backgroundColor: `${brand}14`, color: theme.menu.fg }}
          >
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" style={{ color: brand }} />
            <div>
              <p className="font-bold">
                {loyalty.kind === 'stamps' ? t('loyaltyStamp', { n: loyalty.added }) : t('loyaltyPoints', { n: loyalty.added })}
              </p>
              <p className="mt-0.5 text-xs" style={{ color: theme.menu.muted }}>
                {loyalty.kind === 'points'
                  ? t('loyaltyBalance', { now: loyalty.now })
                  : loyalty.goal && loyalty.now >= loyalty.goal
                    ? t('loyaltyRewardReady', { now: loyalty.now, goal: loyalty.goal })
                    : loyalty.goal
                      ? t('loyaltyStampsLeft', { now: loyalty.now, goal: loyalty.goal, left: loyalty.goal - loyalty.now })
                      : null}
              </p>
            </div>
          </div>
        ) : null}

        {status === 'ready' || status === 'served' ? (
          <div className="no-print mt-4 rounded-xl border p-3 text-center" style={{ borderColor: theme.menu.border }}>
            {myRating ? (
              <p className="flex items-center justify-center gap-1.5 text-sm font-bold">
                {Array.from({ length: 5 }, (_, index) => (
                  <Star key={index} className="h-4 w-4" style={index < myRating ? { color: '#f59e0b', fill: '#f59e0b' } : { color: theme.menu.muted }} />
                ))}
                <span className="ms-1">{t('rateThanks')}</span>
              </p>
            ) : (
              <form action={rateOrderAction}>
                <input type="hidden" name="slug" value={slug} />
                <input type="hidden" name="token" value={token} />
                <p className="text-sm font-bold">{t('rateTitle')}</p>
                <p className="text-xs" style={{ color: theme.menu.muted }}>{t('rateHint')}</p>
                <div className="mt-2 flex items-center justify-center gap-1" dir="ltr">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="submit"
                      name="rating"
                      value={value}
                      aria-label={t('rateStar', { n: value })}
                      className="grid h-10 w-10 place-items-center rounded-full transition hover:scale-110"
                    >
                      <Star className="h-7 w-7" style={{ color: '#f59e0b' }} />
                    </button>
                  ))}
                </div>
              </form>
            )}
          </div>
        ) : null}

        {menuSettings.waiterCall && order.mode === 'dine_in' ? (
          <form action="/api/waiter-call" method="post" className="no-print mt-3">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="table" value={order.table_label ?? ''} />
            <input type="hidden" name="back" value={`/m/${slug}/order/${token}`} />
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold"
              style={{ borderColor: brand, color: brand }}
            >
              <BellRing className="h-4 w-4" />
              {waiterSent ? t('waiterSent') : t('callWaiter')}
            </button>
          </form>
        ) : null}
        {order.mode === 'dine_in' && order.table_label && status !== 'cancelled' ? (
          order.paid_at ? (
            <p
              className="no-print mt-3 flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
              style={{ backgroundColor: theme.menu.accent, color: brand }}
              data-testid="bill-paid"
            >
              <CheckCircle2 className="h-4 w-4" />
              {t('billPaid')}
            </p>
          ) : (
            <form action="/api/waiter-call" method="post" className="no-print mt-2">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="kind" value="bill" />
              <input type="hidden" name="table" value={order.table_label} />
              <input type="hidden" name="back" value={`/m/${slug}/order/${token}`} />
              <button
                type="submit"
                data-testid="request-bill"
                className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-bold"
                style={{ backgroundColor: brand, color: onBrand(brand) }}
              >
                <Receipt className="h-4 w-4" />
                {billSent ? t('billRequested') : t('requestBill')}
              </button>
            </form>
          )
        ) : null}
      </div>

      {order.loyalty_card_code === EXISTING_CARD ? (
        <div className="no-print mx-4 mt-4 rounded-2xl border p-4" style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}>
          <p className="flex items-center gap-2 text-sm font-bold">
            <CreditCard className="h-4 w-4" style={{ color: brand }} />
            {t('cardExists')}
          </p>
          <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>{t('cardExistsHint')}</p>
        </div>
      ) : order.loyalty_card_code ? (
        <div className="no-print mx-4 mt-4 rounded-2xl border p-4" style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}>
          <p className="flex items-center gap-2 text-sm font-bold">
            <CreditCard className="h-4 w-4" style={{ color: brand }} />
            {t('cardReady')}
          </p>
          <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>{t('cardReadyHint')}</p>
          <Link
            href={`/card/${order.loyalty_card_code}`}
            className="mt-3 inline-flex rounded-lg px-4 py-2 text-sm font-bold"
            style={{ backgroundColor: brand, color: onBrand(brand) }}
          >
            {t('openCard')}
          </Link>
        </div>
      ) : menu?.loyalty_slug ? (
        <div className="no-print mx-4 mt-4 rounded-2xl border p-4" style={{ backgroundColor: theme.menu.card, borderColor: theme.menu.border }}>
          <p className="flex items-center gap-2 text-sm font-bold">
            <Sparkles className="h-4 w-4" style={{ color: brand }} />
            {t('loyaltyTitle')}
          </p>
          <p className="mt-1 text-xs" style={{ color: theme.menu.muted }}>{t('loyaltyAfterOrder')}</p>
          <Link
            href={joinPath(menu.loyalty_slug)}
            className="mt-3 inline-flex rounded-lg px-4 py-2 text-sm font-bold"
            style={{ backgroundColor: brand, color: onBrand(brand) }}
          >
            {t('loyaltyCta')}
          </Link>
        </div>
      ) : null}

      {cancelNote ? (
        <p
          className="no-print mx-4 mt-4 rounded-xl border p-3 text-center text-sm font-semibold"
          style={{ borderColor: theme.menu.border, backgroundColor: theme.menu.card }}
          data-testid="cancel-note"
          data-note={cancelNote}
        >
          {t(`guestCancel.${cancelNote}`)}
        </p>
      ) : null}

      {cancelLeft > 0 ? (
        <details className="no-print mx-4 mt-4 rounded-2xl border p-3 text-sm" style={{ borderColor: theme.menu.border, backgroundColor: theme.menu.card }} data-testid="guest-cancel">
          <summary className="cursor-pointer text-center font-semibold" style={{ color: theme.menu.muted }}>
            {t('guestCancel.open', { n: cancelLeft })}
          </summary>
          <form action={cancelOrderAction} className="mt-3 space-y-2">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="token" value={token} />
            <p className="text-xs" style={{ color: theme.menu.muted }}>{t('guestCancel.why')}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {GUEST_CANCEL_REASONS.map((reason) => (
                <label key={reason} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs" style={{ borderColor: theme.menu.border }}>
                  <input type="radio" name="reason" value={reason} />
                  {t(`guestCancel.reason.${reason}`)}
                </label>
              ))}
            </div>
            <button type="submit" className="w-full rounded-xl border-2 border-red-600 px-3 py-2 text-sm font-bold text-red-700" data-testid="guest-cancel-confirm">
              {t('guestCancel.confirm')}
            </button>
          </form>
        </details>
      ) : shopChat ? (
        <p className="no-print mx-4 mt-4 text-center text-xs" style={{ color: theme.menu.muted }} data-testid="cancel-through-shop">
          {t('guestCancel.throughShop')}{' '}
          <a href={shopChat} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
            {t('guestCancel.contactShop')}
          </a>
        </p>
      ) : null}

      <RememberOrder slug={slug} token={token} />
      <div className="no-print mt-6 flex justify-center px-4">
        {/* opens the order as a till receipt, sized for a receipt printer, and prints it */}
        <a
          href={`/m/${encodeURIComponent(slug)}/order/${token}/receipt?auto=1`}
          className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-bold"
          style={{ borderColor: theme.menu.border, backgroundColor: theme.menu.card, color: theme.menu.fg }}
          data-testid="print-button"
        >
          <Printer className="h-4 w-4" />
          {t('printInvoice')}
        </a>
      </div>

      <div className="no-print mt-3 px-4 text-center">
        <Link
          href={`/m/${encodeURIComponent(slug)}`}
          className="inline-flex rounded-lg px-4 py-2 text-sm font-bold"
          style={{ backgroundColor: brand, color: onBrand(brand) }}
        >
          {t('backToMenu')}
        </Link>
      </div>
    </main>
    </div>
  );
}
