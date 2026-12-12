import { getTranslations } from 'next-intl/server';
import type { PlanRow } from './billing/entitlements';
import { getWalletState } from './wallet/config';

/**
 * The one list of what a plan includes, built from the plan's own settings
 * (features and branch limit, set by the platform admin). The landing page and
 * the billing page both show this, so they can never disagree.
 */
export async function planPoints(
  plan: Pick<PlanRow, 'features' | 'branch_limit'> &
    Partial<Pick<PlanRow, 'item_limit' | 'table_limit' | 'customer_limit' | 'staff_limit'>>
): Promise<string[]> {
  const t = await getTranslations('planPoints');
  const has = (feature: string) => (plan.features as string[]).includes(feature);
  const capped = (value: number | null | undefined) => value !== null && value !== undefined;

  // What sets plans apart comes first: every limit, said even when there is none,
  // so the cards line up and the bigger plan visibly gives more.
  const points = [plan.branch_limit === null ? t('branchesUnlimited') : t('branches', { n: Number(plan.branch_limit) })];
  points.push(capped(plan.item_limit) ? t('itemsLimit', { n: Number(plan.item_limit) }) : t('itemsUnlimited'));
  if (has('orders')) points.push(capped(plan.table_limit) ? t('tablesLimit', { n: Number(plan.table_limit) }) : t('tablesUnlimited'));
  points.push(capped(plan.staff_limit) ? t('staffLimit', { n: Number(plan.staff_limit) }) : t('staffUnlimited'));
  if (has('loyalty')) points.push(capped(plan.customer_limit) ? t('customersLimit', { n: Number(plan.customer_limit) }) : t('customersUnlimited'));

  points.push(t('menu'), t('qr'), t('editPrices'), t('bilingual'));
  if (has('orders')) points.push(t('ordersTypes'), t('ordersScreen'), t('waiter'));
  if (has('daily_digest')) points.push(t('digest'));
  if (has('loyalty')) points.push(t('loyaltyCards'), t('regulars'));
  // the points log exists only with loyalty
  if (has('loyalty') && has('csv_export')) points.push(t('export'));
  // sold only once Google Wallet is set up on the platform
  if (has('wallet_messages') && (await getWalletState()).configured) points.push(t('walletMessages'));
  return points;
}
