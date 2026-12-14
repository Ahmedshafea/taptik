import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { getProgramById, joinUrlFor, listMenu, listProgramRewards } from '@/lib/repo';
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
  if (planLock) return <PlanLocked feature="loyalty" reason={planLock} />;
  const program = await getProgramById(merchant.id, id);
  if (!program) notFound();

  const [rewards, sections] = await Promise.all([listProgramRewards(merchant.id, program.id), listMenu(merchant.id)]);
  const menu = { sections: sections.map((section) => ({ id: section.id, name: section.name_ar, items: section.items.map((item) => ({ id: item.id, name: item.name_ar })) })) };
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
        rewards={rewards.map((reward) => ({ title: reward.title, cost: String(reward.cost_points), gives: reward.gives }))}
        menu={menu}
        merchantName={merchant.name}
        currency={merchant.currency}
        joinUrl={joinUrl}
        locale={locale}
      />
    </div>
  );
}
