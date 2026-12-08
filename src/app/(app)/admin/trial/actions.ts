'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requirePlatformAdmin } from '@/lib/auth';
import { logAdmin } from '@/lib/admin-audit';
import { all, nowIso, run } from '@/lib/db';
import { startTrial } from '@/lib/billing/service';
import { BILLING_KEYS, getBillingConfig } from '@/lib/platform-config';
import { listPlansAdmin, savePlatformSetting } from '@/lib/repo';
import { PLAN_CURRENCIES } from '@/lib/plan-currencies';
import { shopState } from '@/lib/shop-state';

const DAY_MS = 86_400_000;

function done(msg: string): never {
  revalidatePath('/', 'layout');
  redirect(`/admin/trial?msg=${msg}&at=${Date.now()}`);
}

const days = (raw: FormDataEntryValue | null, max = 90) => {
  const n = Math.round(Number(raw ?? 0));
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
};

/**
 * The trial new shops get: on or off, how many days on each plan, what it
 * opens and whether plan limits apply. Saved straight into the plans, so the
 * home page, sign-up and billing show it at once.
 */
export async function saveTrialSettingsAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin('full');
  const plans = await listPlansAdmin([...PLAN_CURRENCIES]);
  const enabled = formData.get('enabled') !== null;
  const wanted: Record<string, number> = {};
  for (const plan of plans) {
    wanted[plan.id] = formData.get(`on_${plan.id}`) !== null ? days(formData.get(`days_${plan.id}`)) : 0;
  }
  if (enabled && Object.values(wanted).every((n) => n === 0)) done('pick_plan');

  // the chosen days are remembered, so switching the trial back on restores them
  await savePlatformSetting({ key: 'trial_last', label: 'Trial days last used', value: JSON.stringify(wanted), isSecret: false, userId: user.id });
  for (const plan of plans) {
    await run('update plans set trial_days = ? where id = ?', [enabled ? wanted[plan.id] : 0, plan.id]);
  }
  const scope = String(formData.get('trial_scope') ?? '') === 'all' ? 'all' : 'plan';
  const limits = String(formData.get('trial_limits') ?? '') === 'none' ? 'none' : 'plan';
  await savePlatformSetting({ key: BILLING_KEYS.trialScope, label: 'Trial opens (plan | all)', value: scope, isSecret: false, userId: user.id });
  await savePlatformSetting({ key: BILLING_KEYS.trialLimits, label: 'Trial limits (plan | none)', value: limits, isSecret: false, userId: user.id });
  await logAdmin({
    admin: { id: user.id, email: user.email },
    action: 'trial_settings',
    detail: `${enabled ? 'on' : 'off'} ${Object.entries(wanted).map(([id, n]) => `${id}=${n}`).join(' ')} scope=${scope} limits=${limits}`,
  });
  done(enabled ? 'saved_on' : 'saved_off');
}

/** Gives a trial to shops that already exist: a whole group, or the ones ticked. */
export async function giveTrialsAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const group = String(formData.get('group') ?? '');
  const length = days(formData.get('days'));
  if (length < 1) done('bad_days');
  const planChoice = String(formData.get('plan') ?? 'own');
  const rules = await getBillingConfig();

  let ids: string[] = [];
  if (group === 'selected') {
    ids = formData.getAll('shop').map(String).filter(Boolean);
  } else {
    const shops = await all<{ id: string; archived_at: string | null; sub_status: string | null; sub_trial_ends_at: string | null; sub_period_end: string | null }>(
      `select m.id, m.archived_at, s.status as sub_status, s.trial_ends_at as sub_trial_ends_at, s.current_period_end as sub_period_end
         from merchants m join subscriptions s on s.merchant_id = m.id where m.slug is distinct from 'platform-console'`
    );
    const now = Date.now();
    ids = shops
      .filter((shop) => {
        const state = shopState(shop, rules.graceDays, now);
        return group === 'pending' ? state === 'pending' : group === 'ended' ? state === 'ended' || state === 'grace' : group === 'stopped' ? state === 'stopped' : false;
      })
      .map((shop) => shop.id);
  }
  if (ids.length === 0) done('none_selected');
  for (const id of ids) {
    await startTrial(id, length, planChoice === 'own' ? null : planChoice);
    await logAdmin({ admin: { id: user.id, email: user.email }, merchantId: id, action: 'trial', detail: `days=${length} plan=${planChoice} (group ${group})` });
  }
  done(`given_${ids.length}`);
}

/** Adds days to running trials: all of them, or one. */
export async function extendTrialsAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const add = days(formData.get('days'), 60);
  if (add < 1) done('bad_days');
  const one = String(formData.get('merchant_id') ?? '');
  const rows = await all<{ merchant_id: string; trial_ends_at: string | null }>(
    `select merchant_id, trial_ends_at from subscriptions where status = 'trialing'${one ? ' and merchant_id = ?' : ''}`,
    one ? [one] : []
  );
  const now = Date.now();
  for (const row of rows) {
    // an expired trial is counted from today
    const from = Math.max(now, row.trial_ends_at ? new Date(row.trial_ends_at).getTime() : now);
    const end = new Date(from + add * DAY_MS).toISOString();
    await run('update subscriptions set trial_ends_at = ?, current_period_end = ?, renewal_notice_for = null, updated_at = ? where merchant_id = ?', [
      end, end, nowIso(), row.merchant_id,
    ]);
    await logAdmin({ admin: { id: user.id, email: user.email }, merchantId: row.merchant_id, action: 'trial_extend', detail: `+${add} days → ${end.slice(0, 10)}` });
  }
  done(rows.length > 0 ? `extended_${rows.length}` : 'none_selected');
}

/** Ends one shop's trial now: it waits for activation again. Nothing is deleted. */
export async function endTrialAction(formData: FormData): Promise<void> {
  const { user } = await requirePlatformAdmin();
  const id = String(formData.get('merchant_id') ?? '');
  if (!id) done('none_selected');
  await run(
    `update subscriptions set status = 'pending', trial_ends_at = null, current_period_end = null, renewal_notice_for = null, updated_at = ?
      where merchant_id = ? and status = 'trialing'`,
    [nowIso(), id]
  );
  await logAdmin({ admin: { id: user.id, email: user.email }, merchantId: id, action: 'trial_end' });
  done('ended');
}
