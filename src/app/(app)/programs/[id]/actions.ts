'use server';

import { parseGives } from '@/lib/reward-gives';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { requireRole } from '@/lib/auth';
import { replaceProgramRewards, RepoError, setProgramLogo, updateProgram } from '@/lib/repo';
import { saveLogo } from '@/lib/uploads';
import { syncProgramClass } from '@/lib/wallet/sync';

export interface EditorState {
  ok?: boolean;
  error?: string | null;
  /** the program saved, but the logo did not: the message says exactly that */
  warning?: string | null;
}

function int(value: FormDataEntryValue | null, fallback: number, min: number, max: number) {
  // an emptied field keeps the default instead of silently becoming 0
  if (String(value ?? '').trim() === '') return fallback;
  const parsed = Math.floor(Number(String(value ?? '')));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function num(value: FormDataEntryValue | null, fallback: number) {
  const parsed = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function saveProgramAction(_prev: EditorState, formData: FormData): Promise<EditorState> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const programId = String(formData.get('program_id') ?? '');

  const name = String(formData.get('name') ?? '').trim();
  if (!name) return { error: 'errors.name_required' };

  const type = String(formData.get('type') ?? 'stamps') === 'points' ? 'points' : 'stamps';
  const maxInvoiceRaw = String(formData.get('max_invoice_amount') ?? '').trim();

  // for points the rewards table is the list the cashier redeems from; the program's own reward
  // fields are only a mirror of its cheapest row, so the card and the wallet pass show one name
  const rewardRows =
    type === 'points'
      ? formData
          .getAll('reward_title')
          .map((value, index) => ({
            title: String(value).trim(),
            cost: Math.floor(Number(String(formData.getAll('reward_cost')[index] ?? 0))),
            gives: parseGives(
              formData.getAll('reward_gives_kind')[index],
              formData.getAll('reward_gives_item')[index],
              formData.getAll('reward_gives_section')[index],
              formData.getAll('reward_gives_value')[index]
            ),
          }))
          .filter((row) => row.title.length > 0 && row.cost > 0)
      : [];
  const cheapest = rewardRows.slice().sort((a, b) => a.cost - b.cost)[0] ?? null;

  let logoWarning: string | null = null;

  try {
    await updateProgram(merchant.id, programId, {
      name,
      type,
      rewardTitle:
        type === 'points'
          ? cheapest?.title ?? null
          : String(formData.get('reward_title') ?? '').trim() || null,
      rewardDescription: String(formData.get('reward_description') ?? '').trim() || null,
      // stamps: the one reward; points: the cheapest row's, as the title above
      rewardGives:
        type === 'stamps'
          ? parseGives(formData.get('reward_gives_kind'), formData.get('reward_gives_item'), formData.get('reward_gives_section'), formData.get('reward_gives_value'))
          : cheapest?.gives ?? null,
      stampsRequired: type === 'stamps' ? int(formData.get('stamps_required'), 8, 1, 100) : null,
      currencyPerPoint: Math.max(0.01, num(formData.get('currency_per_point'), 1)),
      rewardCostPoints:
        type === 'points' ? cheapest?.cost ?? 0 : int(formData.get('reward_cost_points'), 100, 1, 1_000_000),
      terms: String(formData.get('terms') ?? '').trim() || null,
      backgroundColor: String(formData.get('background_color') ?? '#0f172a'),
      textColor: String(formData.get('text_color') ?? '#ffffff'),
      minMinutesBetweenStamps: int(formData.get('min_minutes_between_stamps'), 30, 0, 10_080),
      maxInvoiceAmount: maxInvoiceRaw ? num(formData.get('max_invoice_amount'), 0) : null,
      invoiceRequired: formData.get('invoice_required') === 'on',
      welcomePoints: int(formData.get('welcome_points'), 0, 0, 100_000),
      joinEnabled: formData.get('join_enabled') === 'on',
      earnFromOrders: formData.get('earn_from_orders') === 'on',
      pointsExpireMonths: [3, 6, 12, 24].includes(Number(formData.get('points_expire_months'))) ? Number(formData.get('points_expire_months')) : null,
      isActive: formData.get('is_active') === 'on',
    });

    if (formData.get('remove_logo') === 'on') {
      await setProgramLogo(merchant.id, programId, null);
    }

    // only point programs have a rewards list; switching away clears the old one
    await replaceProgramRewards(merchant.id, programId, type === 'points' ? rewardRows : []);

    const logo = formData.get('logo');
    if (logo instanceof File && logo.size > 0) {
      // the program is already saved at this point; a bad image must not look like a lost save
      try {
        const url = await saveLogo(logo, `program-${programId}`);
        await setProgramLogo(merchant.id, programId, url);
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message === 'logo_type' || message === 'logo_too_large') logoWarning = `errors.${message}`;
        else throw error;
      }
    }
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    throw error;
  }

  revalidatePath('/programs');
  revalidatePath(`/programs/${programId}`);

  // Google Wallet class: after the response, and only when it is configured.
  // A failure here never reaches the person saving the program.
  after(async () => {
    await syncProgramClass(merchant.id, programId);
  });

  return { ok: true, warning: logoWarning };
}
