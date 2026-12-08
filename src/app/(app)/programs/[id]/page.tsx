import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { getProgramById, joinUrlFor, listProgramRewards } from '@/lib/repo';
import { ProgramEditor } from './program-editor';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';

export const dynamic = 'force-dynamic';

export default async function ProgramEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { merchant } = await requireRole(['owner', 'manager']);
  const planLock = await featureBlockReason(merchant.id, 'loyalty');
  if (planLock) return <PlanLocked feature="loyalty" blocked={planLock === 'subscription_blocked'} />;
  const program = await getProgramById(merchant.id, id);
  if (!program) notFound();

  const rewards = await listProgramRewards(merchant.id, program.id);
  const joinUrl = await joinUrlFor(program.slug);
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const t = await getTranslations('programs');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{program.name}</h1>
        <p className="page-subtitle">{t('editorSubtitle')}</p>
      </div>

      <ProgramEditor
        program={program}
        rewards={rewards.map((reward) => ({ title: reward.title, cost: String(reward.cost_points) }))}
        merchantName={merchant.name}
        merchantLogo={merchant.logo_url}
        currency={merchant.currency}
        joinUrl={joinUrl}
        locale={locale}
      />
    </div>
  );
}
