'use client';

import { shrinkInputFile } from '@/lib/client-image';
import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CopyButton } from '@/components/copy-button';
import type { Program } from '@/lib/types';
import { saveProgramAction, type EditorState } from './actions';
import { RewardGivesFields, type MenuChoice } from './reward-gives-fields';
import type { RewardGives } from '@/lib/reward-gives';

interface RewardRow {
  title: string;
  cost: string;
  gives?: RewardGives;
  /** keeps each row's fields with it when a row is removed */
  key?: string;
}

let rowKey = 0;

export function ProgramEditor({
  program,
  rewards,
  merchantName,
  currency,
  joinUrl,
  locale,
  menu,
}: {
  program: Program;
  rewards: RewardRow[];
  menu: MenuChoice;
  merchantName: string;
  currency: string;
  joinUrl: string;
  locale: 'ar' | 'en';
}) {
  const t = useTranslations('programs');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');

  const [state, formAction, pending] = useActionState<EditorState, FormData>(saveProgramAction, {});
  const [name, setName] = useState(program.name);
  const [type, setType] = useState<'stamps' | 'points'>(program.type === 'points' ? 'points' : 'stamps');
  const [rewardTitle, setRewardTitle] = useState(program.reward_title ?? '');
  const [stampsRequired, setStampsRequired] = useState(String(program.stamps_required ?? 8));
  const [currencyPer, setCurrencyPer] = useState(String(program.currency_per_point ?? 1));
  const [rewardCost] = useState(String(program.reward_cost_points ?? 100));
  const [terms, setTerms] = useState(program.terms ?? '');
  const [background, setBackground] = useState(program.background_color || '#0f172a');
  const [textColor, setTextColor] = useState(program.text_color || '#ffffff');
  const [minMinutes, setMinMinutes] = useState(String(program.min_minutes_between_stamps ?? 30));
  const [maxInvoice, setMaxInvoice] = useState(
    program.max_invoice_amount === null ? '' : String(program.max_invoice_amount)
  );
  const [invoiceRequired, setInvoiceRequired] = useState(program.invoice_required);
  const [welcomePoints, setWelcomePoints] = useState(String(program.welcome_points ?? 0));
  const [joinEnabled, setJoinEnabled] = useState(program.join_enabled);
  const [earnFromOrders, setEarnFromOrders] = useState(program.earn_from_orders);
  const [isActive, setIsActive] = useState(program.is_active);
  const [rows, setRows] = useState<RewardRow[]>(
    rewards.length > 0
      ? rewards.map((row) => ({ title: row.title, cost: String(row.cost), gives: row.gives ?? null, key: `r${++rowKey}` }))
      : [{ title: '', cost: '', gives: null, key: `r${++rowKey}` }]
  );
  const [logoPreview, setLogoPreview] = useState<string | null>(program.logo_url);
  const [removeLogo, setRemoveLogo] = useState(false);

  const cheapestReward = rows
    .filter((row) => row.title.trim().length > 0 && Number(row.cost) > 0)
    .sort((a, b) => Number(a.cost) - Number(b.cost))[0];
  const pointsReward = cheapestReward?.title ?? program.reward_title ?? '';

  const stampCount = Math.min(Math.max(Number(stampsRequired) || 0, 1), 24);
  const previewLogo = removeLogo ? null : logoPreview;
  const rewardLine =
    type === 'stamps'
      ? t('previewStamps', { count: Number(stampsRequired) || 0, reward: rewardTitle || t('rewardFallback') })
      : t('previewPoints', { per: currencyPer || '1', currency, reward: pointsReward || t('rewardFallback') });

  return (
    <form action={formAction} className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <input type="hidden" name="program_id" value={program.id} />

      <div className="space-y-4">
        {state.ok ? (
          <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{t('saved')}</p>
        ) : null}
        {state.error ? <p className="error-text">{tErrors(state.error.replace('errors.', '') as never)}</p> : null}
        {state.warning ? (
          <p
            data-testid="logo-warning"
            className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          >
            {t('logoWarning', { reason: tErrors(state.warning.replace('errors.', '') as never) })}
          </p>
        ) : null}

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('basics')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="field">
              <Label htmlFor="name">{t('name')}</Label>
              <Input id="name" name="name" value={name} onChange={(event) => setName(event.target.value)} required />
            </div>

            <div className="field">
              <Label>{t('type')}</Label>
              <div className="flex gap-2">
                {(['stamps', 'points'] as const).map((option) => (
                  <label
                    key={option}
                    className={`flex flex-1 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                      type === option ? 'border-primary bg-accent' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="type"
                      value={option}
                      checked={type === option}
                      onChange={() => setType(option)}
                    />
                    {t(`types.${option}` as never)}
                  </label>
                ))}
              </div>
            </div>

            {type === 'stamps' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="field">
                  <Label htmlFor="stamps_required">{t('stamps.count')}</Label>
                  <Input
                    id="stamps_required"
                    name="stamps_required"
                    type="number"
                    min="1"
                    max="100"
                    dir="ltr"
                    value={stampsRequired}
                    onChange={(event) => setStampsRequired(event.target.value)}
                  />
                </div>
                <div className="field">
                  <Label htmlFor="reward_title">{t('stamps.reward')}</Label>
                  <Input
                    id="reward_title"
                    name="reward_title"
                    value={rewardTitle}
                    onChange={(event) => setRewardTitle(event.target.value)}
                    placeholder={t('stamps.rewardPlaceholder')}
                  />
                </div>
                <div className="sm:col-span-2">
                  <RewardGivesFields initial={program.reward_gives} menu={menu} currency={currency} />
                </div>
              </div>
            ) : (
              <div className="field">
                <Label htmlFor="currency_per_point">{t('points.rate')}</Label>
                <Input
                  id="currency_per_point"
                  name="currency_per_point"
                  type="number"
                  step="0.01"
                  min="0.01"
                  dir="ltr"
                  value={currencyPer}
                  onChange={(event) => setCurrencyPer(event.target.value)}
                />
                <p className="hint-text">{t('points.rateHint')}</p>
              </div>
            )}

            {type === 'points' ? (
              <div className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium">{t('points.rewards')}</p>
                <p className="hint-text">{t('points.rewardsHint')}</p>
                {rows.map((row, index) => (
                  <div key={row.key ?? index} className="space-y-1.5 rounded-md border p-2">
                  <div className="flex items-end gap-2">
                    <div className="field flex-1">
                      <Label htmlFor={`reward-title-${index}`}>{t('points.rewardTitle')}</Label>
                      <Input
                        id={`reward-title-${index}`}
                        name="reward_title"
                        value={row.title}
                        onChange={(event) =>
                          setRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, title: event.target.value } : item
                            )
                          )
                        }
                      />
                    </div>
                    <div className="field w-28">
                      <Label htmlFor={`reward-cost-${index}`}>{t('points.rewardCost')}</Label>
                      <Input
                        id={`reward-cost-${index}`}
                        name="reward_cost"
                        type="number"
                        min="1"
                        dir="ltr"
                        value={row.cost}
                        onChange={(event) =>
                          setRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, cost: event.target.value } : item
                            )
                          )
                        }
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setRows((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      aria-label={tCommon('delete')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <RewardGivesFields initial={row.gives ?? null} menu={menu} currency={currency} />
                  </div>
                ))}
                <Button type="button" size="sm" variant="outline" onClick={() => setRows((current) => [...current, { title: '', cost: '', gives: null, key: `r${++rowKey}` }])}>
                  <Plus className="h-4 w-4" />
                  {t('points.addReward')}
                </Button>
              </div>
            ) : (
              <input type="hidden" name="reward_cost_points" value={rewardCost} />
            )}

            <div className="field">
              <Label htmlFor="terms">{t('terms')}</Label>
              <Textarea
                id="terms"
                name="terms"
                rows={2}
                value={terms}
                onChange={(event) => setTerms(event.target.value)}
                placeholder={t('termsPlaceholder')}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('design')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <Label htmlFor="logo">{t('logo')}</Label>
                <input
                  id="logo"
                  name="logo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="block w-full text-sm"
                  onChange={async (event) => {
                    const file = await shrinkInputFile(event.currentTarget, 1000);
                    if (!file) return;
                    setRemoveLogo(false);
                    setLogoPreview(URL.createObjectURL(file));
                  }}
                />
                <p className="hint-text">{t('logoHint')}</p>
              </div>
              <div className="field">
                <Label>{t('logoCurrent')}</Label>
                <div className="flex items-center gap-2">
                  {previewLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previewLogo} alt="" className="h-10 w-10 rounded border object-contain" />
                  ) : (
                    <span className="text-xs text-muted-foreground">{tCommon('none')}</span>
                  )}
                  {program.logo_url || logoPreview ? (
                    <label className="flex items-center gap-1 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        name="remove_logo"
                        checked={removeLogo}
                        onChange={(event) => setRemoveLogo(event.target.checked)}
                      />
                      {t('logoRemove')}
                    </label>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <Label htmlFor="background_color">{t('background')}</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="background_color"
                    name="background_color"
                    type="color"
                    value={background}
                    onChange={(event) => setBackground(event.target.value)}
                    className="h-9 w-14 rounded border"
                  />
                  <span dir="ltr" className="num text-xs text-muted-foreground">
                    {background}
                  </span>
                </div>
              </div>
              <div className="field">
                <Label htmlFor="text_color">{t('textColor')}</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="text_color"
                    name="text_color"
                    type="color"
                    value={textColor}
                    onChange={(event) => setTextColor(event.target.value)}
                    className="h-9 w-14 rounded border"
                  />
                  <span dir="ltr" className="num text-xs text-muted-foreground">
                    {textColor}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('protection')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                {/* the owner's choice: a stamp/points on every order, or a minimum gap on the same card */}
                <label className="flex items-start gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4"
                    checked={minMinutes === '0'}
                    onChange={(event) => setMinMinutes(event.target.checked ? '0' : '30')}
                  />
                  <span>
                    {t('everyOrder')}
                    <span className="block text-xs font-normal text-muted-foreground">{t('everyOrderHint')}</span>
                  </span>
                </label>
                {minMinutes === '0' ? (
                  <input type="hidden" name="min_minutes_between_stamps" value="0" />
                ) : (
                  <>
                    <Label htmlFor="min_minutes_between_stamps">{t('minMinutes')}</Label>
                    <Input
                      id="min_minutes_between_stamps"
                      name="min_minutes_between_stamps"
                      type="number"
                      min="1"
                      dir="ltr"
                      value={minMinutes}
                      onChange={(event) => setMinMinutes(event.target.value)}
                    />
                    <p className="hint-text">{t('minMinutesHint')}</p>
                  </>
                )}
              </div>
              <div className="field">
                <Label htmlFor="max_invoice_amount">{t('maxInvoice')}</Label>
                <Input
                  id="max_invoice_amount"
                  name="max_invoice_amount"
                  type="number"
                  min="0"
                  step="0.01"
                  dir="ltr"
                  value={maxInvoice}
                  onChange={(event) => setMaxInvoice(event.target.value)}
                  placeholder={t('maxInvoiceHint')}
                />
              </div>
              <div className="field">
                <Label htmlFor="welcome_points">{t('welcomePoints')}</Label>
                <Input
                  id="welcome_points"
                  name="welcome_points"
                  type="number"
                  min="0"
                  dir="ltr"
                  value={welcomePoints}
                  onChange={(event) => setWelcomePoints(event.target.value)}
                />
                <p className="hint-text">{t('welcomeHint')}</p>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="invoice_required"
                checked={invoiceRequired}
                onChange={(event) => setInvoiceRequired(event.target.checked)}
              />
              {t('invoiceRequired')}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="join_enabled"
                checked={joinEnabled}
                onChange={(event) => setJoinEnabled(event.target.checked)}
              />
              {t('joinEnabled')}
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="earn_from_orders"
                data-testid="earn-from-orders"
                className="mt-1"
                checked={earnFromOrders}
                onChange={(event) => setEarnFromOrders(event.target.checked)}
              />
              <span>
                {t('earnFromOrders')}
                <span className="block text-xs text-muted-foreground">{t('earnFromOrdersHint')}</span>
              </span>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('expiryTitle')}</span>
              <select name="points_expire_months" data-testid="points-expiry" defaultValue={program.points_expire_months ?? ''} className="input">
                <option value="">{t('expiryNever')}</option>
                {[3, 6, 12, 24].map((months) => (
                  <option key={months} value={months}>
                    {t('expiryAfter', { n: months })}
                  </option>
                ))}
              </select>
              <span className="hint-text">{t('expiryHint')}</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="is_active"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
              />
              {t('active')}
            </label>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? tCommon('loading') : tCommon('save')}
          </Button>
          <a
            className="inline-flex h-9 items-center rounded-md border px-3 text-sm hover:bg-accent"
            href={`/api/programs/${program.id}/poster?format=a5&locale=${locale}`}
          >
            {t('posterA5')}
          </a>
          <a
            className="inline-flex h-9 items-center rounded-md border px-3 text-sm hover:bg-accent"
            href={`/api/programs/${program.id}/poster?format=stand&locale=${locale}`}
          >
            {t('posterStand')}
          </a>
        </div>
      </div>

      <div className="space-y-3 lg:sticky lg:top-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{t('preview')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-2xl p-4 shadow-sm" style={{ background, color: textColor }}>
              <div className="flex items-center gap-2">
                {previewLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewLogo} alt="" className="h-9 w-9 rounded bg-white/90 object-contain p-0.5" />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{name || t('name')}</p>
                  <p className="truncate text-[11px] opacity-70">{merchantName}</p>
                </div>
              </div>

              <div className="mt-4">
                {type === 'stamps' ? (
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: stampCount }).map((_, index) => (
                      <span
                        key={index}
                        className="grid h-6 w-6 place-items-center rounded-full border text-[10px]"
                        style={{ borderColor: textColor, opacity: index < 3 ? 1 : 0.35 }}
                      >
                        {index < 3 ? '★' : ''}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="num text-2xl font-bold">
                    120 <span className="text-xs font-normal opacity-70">{t('previewPointsUnit')}</span>
                  </p>
                )}
              </div>

              <p className="mt-3 text-xs leading-relaxed opacity-90">{rewardLine}</p>
              {terms ? <p className="mt-2 text-[10px] leading-relaxed opacity-60">{terms}</p> : null}
            </div>

            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">{t('joinLink')}</p>
              <p dir="ltr" className="truncate rounded bg-muted px-2 py-1 text-[11px]">
                {joinUrl}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <CopyButton value={joinUrl} />
                <a
                  className="inline-flex items-center rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                  href={`/api/qr?text=${encodeURIComponent(joinUrl)}&size=900&download=qr.png`}
                >
                  {t('qrPng')}
                </a>
                <a
                  className="inline-flex items-center rounded-md border px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
                  href={joinUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('openJoin')}
                </a>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
