import { notFound } from 'next/navigation';
import { hasFeature } from '@/lib/billing/entitlements';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPublicProgram } from '@/lib/repo';
import { decodeSlug } from '@/lib/slug';
import { rewardSummary } from '@/lib/program-text';
import { Card, CardContent } from '@/components/ui/card';
import { JoinForm } from './join-form';
import { SavedCardLink } from '@/components/saved-card';

export const dynamic = 'force-dynamic';

export default async function JoinPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  // the route param arrives percent-encoded for Arabic names; slugs are stored raw
  const slug = decodeSlug(rawSlug);
  const found = await getPublicProgram(slug);
  if (!found) notFound();
  // joining is part of the loyalty plan
  if (!(await hasFeature(found.merchant.id, 'loyalty'))) notFound();

  const t = await getTranslations('join');
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const { program, merchant } = found;
  const logo = program.logo_url ?? merchant.logo_url;
  const open = program.is_active && program.join_enabled;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 p-5">
      <div className="rounded-2xl p-6 text-center shadow-sm" style={{ background: program.background_color, color: program.text_color }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="mx-auto mb-3 h-16 w-16 rounded-xl bg-white/90 object-contain p-1" />
        ) : (
          <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-xl bg-white/15 text-xl font-bold">
            {merchant.name.slice(0, 1)}
          </div>
        )}
        <p className="text-xs opacity-75">{merchant.name}</p>
        <h1 className="mt-1 text-xl font-bold">{program.name}</h1>
        <p className="mt-3 text-sm leading-relaxed opacity-90">
          {rewardSummary(program, locale, merchant.currency)}
        </p>
        {program.terms ? <p className="mt-3 text-[11px] leading-relaxed opacity-60">{program.terms}</p> : null}
      </div>

      <SavedCardLink
        merchantId={merchant.id}
        label={t('openMyCard')}
        className="block rounded-xl px-4 py-3 text-center text-sm font-bold shadow-sm"
        style={{ background: program.background_color, color: program.text_color }}
      />

      <Card>
        <CardContent className="p-5">
          {open ? (
            <>
              <p className="mb-3 text-sm text-muted-foreground">{t('subtitle')}</p>
              <JoinForm slug={slug} country={found.merchant.country} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t('closed')}</p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
