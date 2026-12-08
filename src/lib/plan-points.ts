import { getTranslations } from 'next-intl/server';
import type { PlanRow } from './billing/entitlements';
import { getWalletState } from './wallet/config';

/**
 * The one list of what a plan includes, built from the plan's own settings
 * (features and branch limit, set by the platform admin). The landing page and
 * the billing page both show this, so they can never disagree.
 */
export async function planPoints(
  plan: Pick<PlanRow, 'features' | 'branch_limit'> & Partial<Pick<PlanRow, 'item_limit' | 'table_limit' | 'customer_limit'>>
): Promise<string[]> {
  const t = await getTranslations('planPoints');
  const has = (feature: string) => (plan.features as string[]).includes(feature);
  const points = [t('menu'), t('qr'), t('editPrices'), t('bilingual')];
  if (has('orders')) points.push(t('ordersTypes'), t('ordersScreen'), t('waiter'));
  if (has('daily_digest')) points.push(t('digest'));
  if (has('loyalty')) points.push(t('loyaltyCards'), t('regulars'));
  // the points log exists only with loyalty
  if (has('loyalty') && has('csv_export')) points.push(t('export'));
  // sold only once Google Wallet is set up on the platform
  if (has('wallet_messages') && (await getWalletState()).configured) points.push(t('walletMessages'));
  points.push(plan.branch_limit === null ? t('branchesUnlimited') : t('branches', { n: Number(plan.branch_limit) }));
  // optional caps the admin set; no line at all when there is none
  if (plan.item_limit !== null && plan.item_limit !== undefined) points.push(t('itemsLimit', { n: Number(plan.item_limit) }));
  if (has('orders') && plan.table_limit !== null && plan.table_limit !== undefined) points.push(t('tablesLimit', { n: Number(plan.table_limit) }));
  if (has('loyalty') && plan.customer_limit !== null && plan.customer_limit !== undefined) {
    points.push(t('customersLimit', { n: Number(plan.customer_limit) }));
  }
  return points;
}
