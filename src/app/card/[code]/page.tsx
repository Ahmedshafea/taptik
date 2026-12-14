import { cache } from 'react';
import { TAPTIK_ICON } from '@/lib/card-icon';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { cardExpiryDate } from '@/lib/points-expiry';
import { getCardByCode } from '@/lib/repo';
import { balanceLabel } from '@/lib/program-text';
import { Card as UiCard, CardContent } from '@/components/ui/card';
import { walletButtonShown } from '@/lib/wallet/config';
import { pushPublicKey } from '@/lib/push';
import { CardActions } from './card-actions';
import { RememberCard } from '@/components/saved-card';

export const dynamic = 'force-dynamic';

// metadata, viewport and the page share one read per request
const loadCardByCode = cache(getCardByCode);

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const found = await loadCardByCode(code);
  const bg = found?.program.background_color.replace('#', '') ?? '0f172a';

  return {
    title: found ? `${found.program.name} · ${found.merchant.name}` : 'Card',
    manifest: `/card/${code}/manifest.webmanifest`,
    // iPhone's home-screen icon: the shop's logo too (card-icon.ts); the address changes with the logo
    icons: {
      apple:
        found && (found.program.logo_url || found.merchant.logo_url)
          ? `/card/${code}/icon?size=180&v=${encodeURIComponent(`${bg}-${(found.program.logo_url || found.merchant.logo_url || '').split('/').pop() ?? ''}`.slice(0, 80))}`
          : TAPTIK_ICON,
    },
    appleWebApp: { capable: true, title: found?.merchant.name ?? 'Card', statusBarStyle: 'default' },
  };
}

export async function generateViewport({ params }: { params: Promise<{ code: string }> }): Promise<Viewport> {
  const { code } = await params;
  const found = await loadCardByCode(code);
  return { themeColor: found?.program.background_color ?? '#0f172a' };
}

export default async function CardPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ wallet?: string }> }) {
  const { code } = await params;
  const found = await loadCardByCode(code);
  if (!found) notFound();

  const t = await getTranslations('card');
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';
  const { card, customer, program, merchant, rewards } = found;
  const logo = program.logo_url ?? merchant.logo_url;
  const stampsTotal = program.stamps_required ?? 0;
  // the whole name: a first word alone can be a title or a nickname ("أهلاً تجربة")
  const firstName = customer.full_name.trim();
  // shown once the platform admin switches it on; ?wallet=1 shows it for testing
  const walletMode: 'on' | 'off' = (await walletButtonShown((await searchParams).wallet === '1')) ? 'on' : 'off';
  // a program whose balance expires: the customer sees the day, while there is a balance to lose
  const expiresOn = card.points > 0 || card.stamps > 0 ? await cardExpiryDate(card.merchant_id, card.id) : null;
  // what the customer can take today, said on the card itself
  const ready: string[] =
    program.type === 'stamps'
      ? stampsTotal > 0 && card.stamps >= stampsTotal
        ? [program.reward_title ?? t('rewardGeneric')]
        : []
      : rewards.filter((reward) => card.points >= reward.cost_points).map((reward) => reward.title);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-4">
      <div className="rounded-2xl p-5 shadow-sm" style={{ background: program.background_color, color: program.text_color }}>
        <div className="flex items-center gap-3">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="h-11 w-11 rounded-lg bg-white/90 object-contain p-1" />
          ) : (
            <div className="grid h-11 w-11 place-items-center rounded-lg bg-white/15 text-base font-bold">
              {merchant.name.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{merchant.name}</p>
            <p className="truncate text-[11px] opacity-75">{program.name}</p>
          </div>
        </div>

        <p className="mt-4 text-sm opacity-90">{t('hello', { name: firstName })}</p>

        <div className="mt-3">
          <p className="text-[11px] opacity-70">{t('balance')}</p>
          <p className="num text-3xl font-bold">{balanceLabel(program, card, locale)}</p>

          {program.type === 'stamps' && stampsTotal > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Array.from({ length: Math.min(stampsTotal, 20) }).map((_, index) => (
                <span
                  key={index}
                  className="grid h-6 w-6 place-items-center rounded-full border text-[10px]"
                  style={{ borderColor: program.text_color, opacity: index < card.stamps ? 1 : 0.3 }}
                >
                  {index < card.stamps ? '★' : ''}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {ready.length > 0 ? (
          <div data-testid="reward-ready" className="mt-4 rounded-xl bg-white/95 p-3 text-sm font-semibold text-emerald-800">
            🎁 {t('rewardReady', { reward: ready.join('، ') })}
          </div>
        ) : null}

        <div className="mt-4 rounded-xl bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/qr?text=${encodeURIComponent(card.card_code ?? '')}&size=460&margin=2`}
            alt={t('code')}
            className="mx-auto h-52 w-52"
          />
        </div>
        <p className="mt-2 text-center text-[11px] opacity-80">{t('showToCashier')}</p>
        <p dir="ltr" className="num mt-1 break-all text-center text-[10px] opacity-60">
          {card.card_number}
        </p>
      </div>

      {program.type === 'points' && rewards.length > 0 ? (
        <UiCard>
          <CardContent className="space-y-2 p-4">
            <p className="text-sm font-medium">{t('rewards')}</p>
            {rewards.map((reward) => (
              <div key={reward.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{reward.title}</span>
                <span className="num text-muted-foreground">{reward.cost_points}</span>
              </div>
            ))}
          </CardContent>
        </UiCard>
      ) : null}

      <UiCard>
        <CardContent className="space-y-3 p-4">
          <CardActions code={code} wallet={walletMode} pushKey={pushPublicKey()} />
          <RememberCard merchantId={card.merchant_id} code={code} />
          {expiresOn ? (
            <p data-testid="card-expiry" className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">
              {t('expiresOn', {
                date: new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: merchant.timezone || 'Africa/Cairo' }).format(expiresOn),
              })}
            </p>
          ) : null}
          {program.terms ? <p className="border-t pt-3 text-[11px] leading-relaxed text-muted-foreground">{program.terms}</p> : null}
        </CardContent>
      </UiCard>
    </main>
  );
}
