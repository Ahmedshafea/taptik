import type { Program, ProgramReward } from './types';

function formatRate(value: number): string {
  const n = Number(value ?? 1);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** One line that says what the customer gets, in the language being shown. */
export function rewardSummary(program: Program, locale: 'ar' | 'en', currency: string): string {
  if (program.type === 'stamps') {
    const count = program.stamps_required ?? 0;
    const reward = program.reward_title?.trim() || (locale === 'ar' ? 'مكافأة' : 'a reward');
    return locale === 'ar'
      ? `اجمع ${count} أختام واحصل على ${reward}`
      : `Collect ${count} stamps and get ${reward}`;
  }

  const per = program.currency_per_point;
  if (locale === 'ar') {
    const rate = `كل ${formatRate(per)} ${currency} = نقطة واحدة`;
    return program.reward_title ? `${rate}، واستبدلها بـ ${program.reward_title}` : rate;
  }
  const rate = `Every ${formatRate(per)} ${currency} = 1 point`;
  return program.reward_title ? `${rate}, redeem for ${program.reward_title}` : rate;
}

/** Short label for the balance shown on a card. */
export function balanceLabel(
  program: Program,
  card: { points: number; stamps: number },
  locale: 'ar' | 'en'
): string {
  if (program.type === 'stamps') {
    const total = program.stamps_required ?? 0;
    return locale === 'ar' ? `${card.stamps} من ${total} أختام` : `${card.stamps} of ${total} stamps`;
  }
  return locale === 'ar' ? `${card.points} نقطة` : `${card.points} points`;
}

export function bestReward(program: Program, rewards: ProgramReward[]): ProgramReward | null {
  if (rewards.length === 0) return null;
  return rewards.find((reward) => reward.cost_points <= program.reward_cost_points) ?? rewards[0];
}
