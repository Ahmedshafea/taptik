import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { joinUrlFor, listPrograms } from '@/lib/repo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CopyButton } from '@/components/copy-button';
import { createProgramAction, deleteProgramAction } from './actions';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';

export const dynamic = 'force-dynamic';

export default async function ProgramsPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string }>;
}) {
  const { merchant } = await requireRole(['owner', 'manager']);
  const planLock = await featureBlockReason(merchant.id, 'loyalty');
  if (planLock) return <PlanLocked feature="loyalty" blocked={planLock === 'subscription_blocked'} />;
  const { msg } = await searchParams;
  const t = await getTranslations('programs');
  const tCommon = await getTranslations('common');
  const tErrors = await getTranslations('errors');
  const locale = await getLocale();

  const programs = await listPrograms(merchant.id);
  const joinUrls = new Map<string, string>();
  for (const program of programs) joinUrls.set(program.id, await joinUrlFor(program.slug));

  const message = msg
    ? msg.startsWith('errors.')
      ? { text: tErrors(msg.replace('errors.', '') as never), tone: 'error' as const }
      : { text: t('saved'), tone: 'ok' as const }
    : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      {message ? (
        <p className={message.tone === 'ok' ? 'rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800' : 'error-text'}>
          {message.text}
        </p>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t('newTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createProgramAction} className="flex flex-wrap items-end gap-2">
            <div className="field flex-1">
              <Label htmlFor="new-program-name">{t('name')}</Label>
              <Input id="new-program-name" name="name" required placeholder={t('namePlaceholder')} />
            </div>
            <div className="field">
              <Label htmlFor="new-program-type">{t('type')}</Label>
              <select
                id="new-program-type"
                name="type"
                className="h-9 w-40 rounded-md border border-input bg-transparent px-3 text-sm shadow-sm"
                defaultValue="stamps"
              >
                <option value="stamps">{t('types.stamps')}</option>
                <option value="points">{t('types.points')}</option>
              </select>
            </div>
            <Button type="submit">{t('create')}</Button>
          </form>
        </CardContent>
      </Card>

      {programs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          {programs.map((program) => {
            const joinUrl = joinUrls.get(program.id) ?? '';
            return (
              <Card key={program.id} className="min-w-0 overflow-hidden">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">{program.name}</CardTitle>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary">{t(`types.${program.type === 'points' ? 'points' : 'stamps'}` as never)}</Badge>
                      <Badge variant={program.is_active ? 'success' : 'secondary'}>
                        {program.is_active ? tCommon('active') : tCommon('inactive')}
                      </Badge>
                      {!program.join_enabled ? <Badge variant="outline">{t('closed')}</Badge> : null}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t('cards')}: <span className="num">{program.cards_count}</span>
                    {program.type === 'stamps'
                      ? ` · ${program.stamps_required ?? 0} ${t('stamps.countShort')}`
                      : ` · ${program.currency_per_point} ${merchant.currency} ${t('points.perUnitShort')}`}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/qr?text=${encodeURIComponent(joinUrl)}&size=180`}
                      alt={t('qr')}
                      width={84}
                      height={84}
                      className="rounded border bg-white p-1"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs text-muted-foreground">{t('joinLink')}</p>
                      <p dir="ltr" className="break-all rounded bg-muted px-2 py-1 text-[11px]">
                        {joinUrl}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <CopyButton value={joinUrl} />
                        <a
                          className="inline-flex items-center rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                          href={`/api/qr?text=${encodeURIComponent(joinUrl)}&size=900&download=qr-${program.slug ?? 'program'}.png`}
                        >
                          {t('qrPng')}
                        </a>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <a
                      className="inline-flex items-center rounded-md border px-2 py-1 text-xs hover:bg-accent"
                      href={`/api/programs/${program.id}/poster?format=a5&locale=${locale}`}
                    >
                      {t('posterA5')}
                    </a>
                    <a
                      className="inline-flex items-center rounded-md border px-2 py-1 text-xs hover:bg-accent"
                      href={`/api/programs/${program.id}/poster?format=stand&locale=${locale}`}
                    >
                      {t('posterStand')}
                    </a>
                    <a
                      className="inline-flex items-center rounded-md border px-2 py-1 text-xs hover:bg-accent"
                      href={joinUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t('openJoin')}
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/programs/${program.id}`}>{t('edit')}</Link>
                    </Button>
                    <form action={deleteProgramAction}>
                      <input type="hidden" name="program_id" value={program.id} />
                      <Button size="sm" variant="ghost" type="submit">
                        {tCommon('delete')}
                      </Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
