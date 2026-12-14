import { forbidden, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { currentUser } from '@/lib/auth';
import { getStaffByUserId, listPlansAdmin } from '@/lib/repo';
import { PLAN_CURRENCIES } from '@/lib/plan-currencies';
import { getBillingConfig } from '@/lib/platform-config';
import { PlansForm } from './plans-form';

export const dynamic = 'force-dynamic';

export default async function AdminPlansPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/admin/plans');

  const staff = await getStaffByUserId(user.id);
  // Platform admin only: everyone else gets a real 403, not a redirect.
  if (!staff?.is_platform_admin) forbidden();
  if (staff.admin_role !== 'full') redirect('/admin-console?denied=1');

  const t = await getTranslations('admin');
  const plans = await listPlansAdmin([...PLAN_CURRENCIES]);
  const billing = await getBillingConfig();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('plansTitle')}</h1>
        <p className="page-subtitle">{t('plansSubtitle')}</p>
      </div>

      <PlansForm plans={plans} currencies={[...PLAN_CURRENCIES]} platform={{ enabled: billing.trialEnabled, days: billing.trialDays }} />
    </div>
  );
}
