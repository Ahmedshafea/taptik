import { describe, expect, it } from 'vitest';
import { noticeState, reminderStage } from '@/lib/billing/renewals';
import { introForShop, upgradeQuote } from '@/lib/billing/service';

const DAY = 86_400_000;
const rules = { reminderDays: [7, 3, 1], afterReminderDays: [1, 4, 7], graceDays: 7 };
const now = new Date('2026-12-14T10:00:00.000Z');
const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();

describe('reminderStage: which reminder is due', () => {
  it('before the end: the reminder day the remaining days fall in', () => {
    expect(reminderStage(at(10), now, rules)).toBeNull();
    expect(reminderStage(at(6.5), now, rules)?.stage).toBe('7');
    expect(reminderStage(at(2.5), now, rules)?.stage).toBe('3');
    expect(reminderStage(at(0.5), now, rules)?.stage).toBe('1');
  });

  it('after the end: the latest «after» day reached, while the grace days last', () => {
    expect(reminderStage(at(-0.5), now, rules)?.stage).toBe('after-1');
    expect(reminderStage(at(-2), now, rules)?.stage).toBe('after-1'); // third day after
    expect(reminderStage(at(-4.5), now, rules)?.stage).toBe('after-4');
    expect(reminderStage(at(-6.5), now, rules)?.stage).toBe('after-7');
    expect(reminderStage(at(-9), now, rules)).toBeNull();
  });

  it('no «before» reminders when the admin set none', () => {
    expect(reminderStage(at(2), now, { ...rules, reminderDays: [] })).toBeNull();
  });
});

describe('noticeState: what was already sent for a period', () => {
  const end = '2026-12-20T00:00:00.000Z';
  it('reads every stored form', () => {
    expect(noticeState(null, end)).toEqual({ main: false, stage: null });
    expect(noticeState(end, end)).toEqual({ main: true, stage: null }); // older rows
    expect(noticeState(`${end}|main`, end)).toEqual({ main: true, stage: null });
    expect(noticeState(`${end}|m|after-4`, end)).toEqual({ main: true, stage: 'after-4' });
    expect(noticeState(`${end}|7`, end)).toEqual({ main: false, stage: '7' });
  });

  it('a marker of another period means nothing was sent for this one', () => {
    expect(noticeState('2026-11-20T00:00:00.000Z|m|1', end)).toEqual({ main: false, stage: null });
  });
});

describe('upgradeQuote: what a dearer plan costs mid-period', () => {
  const sub = (price: number) => ({
    status: 'active' as 'active' | 'trialing',
    price_per_month: price,
    current_period_start: new Date(now.getTime() - 15 * DAY).toISOString(),
    current_period_end: new Date(now.getTime() + 15 * DAY).toISOString(),
  });

  it('charges only the difference for the days left, rounded to the pound', () => {
    const quote = upgradeQuote(sub(300), 500, now.getTime());
    expect(quote?.amount).toBe(100); // (500 - 300) × 15/30
    expect(quote?.daysLeft).toBe(15);
    expect(quote?.periodDays).toBe(30);
  });

  it('nothing to quote for a cheaper plan, an ended period or a trial', () => {
    expect(upgradeQuote(sub(500), 300, now.getTime())).toBeNull();
    expect(upgradeQuote({ ...sub(300), current_period_end: at(-1) }, 500, now.getTime())).toBeNull();
    expect(upgradeQuote({ ...sub(300), status: 'trialing' as const }, 500, now.getTime())).toBeNull();
  });
});

describe('introForShop: who pays the intro price', () => {
  const intro = { price: 149, months: 3 };
  const trial = { status: 'trialing', intro_ends_at: null };

  it('a trial shop gets the intro, once', () => {
    expect(introForShop(trial, intro, 249)).toEqual(intro);
    expect(introForShop(null, intro, 249)).toEqual(intro);
  });

  it('a shop already paying full price does not', () => {
    expect(introForShop({ status: 'active', intro_ends_at: null }, intro, 249)).toBeNull();
    expect(introForShop({ status: 'past_due', intro_ends_at: null }, intro, 249)).toBeNull();
    expect(introForShop({ status: 'trialing', intro_ends_at: '2027-01-01T00:00:00.000Z' }, intro, 249)).toBeNull();
  });

  it('no intro, or one that is not cheaper, means the full price', () => {
    expect(introForShop(trial, null, 249)).toBeNull();
    expect(introForShop(trial, { price: 249, months: 3 }, 249)).toBeNull();
    expect(introForShop(trial, { price: 300, months: 3 }, 249)).toBeNull();
    expect(introForShop(trial, { price: 149, months: 0 }, 249)).toBeNull();
  });
});
