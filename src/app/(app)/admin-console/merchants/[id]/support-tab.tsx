import { getLocale, getTranslations } from 'next-intl/server';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { canReopen, getAppBaseUrl, getAppSettings, getSupportView, STUCK_HOURS } from '@/lib/repo';
import { menuOpenState } from '@/lib/hours';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyButton } from '@/components/copy-button';
import { ActionDialog } from '@/components/action-dialog';
import { supportReopenOrderAction, supportResendInviteAction, supportUnlockAction } from '../support-actions';

const field = 'h-9 rounded-md border bg-background px-2.5 text-sm';
const small = 'rounded-md border px-2 py-1 text-xs hover:bg-muted';

/**
 * What support sees of a shop instead of entering it: its settings, people, menu,
 * latest orders and ratings, with the few safe fixes next to the thing they fix.
 */
export async function SupportTab({ id, timezone, currency }: { id: string; timezone: string; currency: string }) {
  const t = await getTranslations('admin.sup');
  const tStatus = await getTranslations('orders.status');
  const tRole = await getTranslations('roles');
  const locale = await getLocale();
  const [view, settings, base] = await Promise.all([getSupportView(id), getAppSettings(id), getAppBaseUrl()]);
  const menu = settings.menu;
  const open = menuOpenState(menu, timezone);
  const yes = (on: boolean) => (on ? t('on') : t('off'));
  const now = Date.now();

  const rows: [string, string][] = [
    [t('ordersEnabled'), yes(menu.ordersEnabled)],
    [t('openNow'), open === null ? t('noHours') : open.open ? t('openYes') : t('openNo')],
    [t('delivery'), menu.deliveryEnabled ? (menu.deliveryZones.length > 0 ? t('zonesN', { n: menu.deliveryZones.length }) : formatMoney(menu.deliveryFee, currency)) : t('off')],
    [t('waiterCall'), yes(menu.waiterCall)],
    [t('charges'), `${t('tax')} ${menu.taxRate}% · ${t('service')} ${menu.serviceRate}%${menu.chargesIncluded ? ` · ${t('included')}` : ''}`],
    [t('rewardsAtOrder'), yes(menu.rewardsAtOrder)],
    [t('bookings'), yes(settings.bookings.enabled)],
    [t('autoAccept'), yes(settings.cashier.autoAccept)],
    [t('printing'), settings.cashier.printing === 'none' ? t('off') : settings.cashier.printing],
    [t('digest'), yes(settings.email.digestEnabled)],
    [t('template'), menu.template || '—'],
  ];

  return (
    <div className="space-y-5" data-testid="support-tab">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('settingsTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm" data-testid="support-settings">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('menuLoyaltyTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              {t('menuCounts', { sections: view.menu.sections, items: view.menu.items })}
              {view.menu.sectionsHidden > 0 ? <span className="text-amber-700"> · {t('sectionsHidden', { n: view.menu.sectionsHidden })}</span> : null}
            </p>
            {view.menu.unavailable.length > 0 ? (
              <details className="rounded-md border">
                <summary className="cursor-pointer px-3 py-2 text-xs font-medium">{t('unavailableN', { n: view.menu.unavailable.length })}</summary>
                <ul className="max-h-48 divide-y overflow-y-auto text-xs">
                  {view.menu.unavailable.map((item) => (
                    <li key={item.id} className="px-3 py-1.5">
                      {item.name}
                      {item.section ? <span className="text-muted-foreground"> · {item.section}</span> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              <p className="text-xs text-muted-foreground">{t('allAvailable')}</p>
            )}
            <p className="text-xs">
              {t('loyaltyLine', {
                programs: view.loyalty.programs,
                cards: formatNumber(view.loyalty.cards),
                wallet: formatNumber(view.loyalty.walletPasses),
                push: formatNumber(view.loyalty.pushPhones),
              })}
            </p>
            {view.loyalty.walletErrors > 0 ? <p className="text-xs text-amber-700">{t('walletErrors', { n: view.loyalty.walletErrors })}</p> : null}
            <p className="text-xs" data-testid="support-ratings">
              {view.ratings.count === 0
                ? t('noRatings')
                : t('ratingsLine', { average: (view.ratings.average ?? 0).toFixed(1), n: view.ratings.count })}
            </p>
            {view.ratings.recent.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5 text-[11px]">
                {view.ratings.recent.map((rating, index) => (
                  <li key={index} className={`rounded-full border px-2 py-0.5 ${rating.rating <= 2 ? 'border-red-200 text-red-700' : ''}`}>
                    {'★'.repeat(rating.rating)} {rating.order_number ? <span className="num">#{rating.order_number}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('staffTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="support-staff">
            <tbody>
              {view.staff.map((member) => (
                <tr key={member.id} className="border-b last:border-0" data-staff={member.email}>
                  <td className="py-2">
                    <p className="font-medium">{member.full_name ?? '—'}</p>
                    <p dir="ltr" className="text-start text-xs text-muted-foreground">{member.email}</p>
                  </td>
                  <td className="py-2 text-xs">
                    {tRole(member.role as 'owner')}
                    {member.branch_name ? ` · ${member.branch_name}` : ''}
                  </td>
                  <td className="py-2 text-xs">
                    {member.locked_for > 0 ? (
                      <span className="font-semibold text-red-700" data-locked="1">{t('lockedMin', { n: Math.ceil(member.locked_for / 60) })}</span>
                    ) : (
                      t(`staffStatus.${member.status}` as never)
                    )}
                  </td>
                  <td className="py-2 text-end">
                    {member.locked_for > 0 ? (
                      <form action={supportUnlockAction}>
                        <input type="hidden" name="merchant_id" value={id} />
                        <input type="hidden" name="staff_id" value={member.id} />
                        <button type="submit" className={small}>{t('unlock')}</button>
                      </form>
                    ) : member.status === 'invited' ? (
                      <form action={supportResendInviteAction}>
                        <input type="hidden" name="merchant_id" value={id} />
                        <input type="hidden" name="staff_id" value={member.id} />
                        <button type="submit" className={small}>{t('resendInvite')}</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint-text mt-2">{t('staffHelp')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t('ordersTitle')}
            {view.stuck > 0 ? <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{t('stuckN', { n: view.stuck, h: STUCK_HOURS })}</span> : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {view.orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('noOrders')}</p>
          ) : (
            <table className="w-full text-sm" data-testid="support-orders">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-1.5 text-start">#</th>
                  <th className="py-1.5 text-start">{t('when')}</th>
                  <th className="py-1.5 text-start">{t('branch')}</th>
                  <th className="py-1.5 text-start">{t('status')}</th>
                  <th className="py-1.5 text-start">{t('total')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {view.orders.map((order) => {
                  const stuck = ['new', 'preparing', 'ready'].includes(order.status) && Date.parse(order.created_at) < now - STUCK_HOURS * 3_600_000;
                  const receipt = order.menu_slug && order.tracking_token ? `${base.replace(/\/$/, '')}/m/${order.menu_slug}/order/${order.tracking_token}/receipt` : null;
                  return (
                    <tr key={order.id} className="border-b last:border-0" data-order={order.order_number}>
                      <td className="num py-1.5">{order.order_number}</td>
                      <td className="num py-1.5 text-xs">{formatDateTime(order.created_at, locale)}</td>
                      <td className="py-1.5 text-xs">{order.branch_name}{order.table_label ? ` · ${order.table_label}` : ''}</td>
                      <td className={`py-1.5 text-xs ${stuck ? 'font-semibold text-amber-700' : ''}`}>{tStatus(order.status as 'new')}</td>
                      <td className="num py-1.5">{formatMoney(order.total, currency)}</td>
                      <td className="py-1.5">
                        <span className="flex flex-wrap justify-end gap-1.5">
                          {receipt ? <CopyButton value={receipt} /> : null}
                          {canReopen(order, now) ? (
                            <ActionDialog label={t('reopen')} title={t('reopenTitle', { n: order.order_number })} testId={`dlg-reopen-${order.order_number}`}>
                              <form action={supportReopenOrderAction} className="space-y-2">
                                <input type="hidden" name="merchant_id" value={id} />
                                <input type="hidden" name="order_id" value={order.id} />
                                <p className="hint-text">{t('reopenHelp')}</p>
                                <div className="flex gap-2">
                                  <input name="reason" required placeholder={t('reasonRequired')} className={`${field} flex-1`} />
                                  <button type="submit" className="h-9 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground">{t('reopen')}</button>
                                </div>
                              </form>
                            </ActionDialog>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="hint-text mt-2">{t('ordersHelp')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
