import { givesColumns, type RewardGives } from '../reward-gives';
import { all, newId, one, run, write } from '../db';
import type { Program, ProgramReward, Subscription } from '../types';
import { makeSlug } from '../slug';
import { releaseMedia } from '../uploads';
import { RepoError, mapProgram, mapReward, ts } from './core';

/* ------------------------------------------------- programs + subscription */

export async function getActiveProgram(merchantId: string): Promise<Program | null> {
  const row = await one<Record<string, unknown>>(
    'select * from programs where merchant_id = ? and is_active = 1 order by created_at asc limit 1',
    [merchantId]
  );
  return row ? mapProgram(row) : null;
}

export async function getSubscription(merchantId: string): Promise<Subscription | null> {
  return one<Subscription>('select * from subscriptions where merchant_id = ?', [merchantId]);
}

/* ------------------------------------------------------ program editor */

export interface ProgramInput {
  name: string;
  type: 'stamps' | 'points';
  rewardTitle: string | null;
  /** what the program's own reward gives on an order; undefined leaves it as it is */
  rewardGives?: RewardGives;
  rewardDescription: string | null;
  stampsRequired: number | null;
  currencyPerPoint: number;
  rewardCostPoints: number;
  terms: string | null;
  backgroundColor: string;
  textColor: string;
  minMinutesBetweenStamps: number;
  maxInvoiceAmount: number | null;
  invoiceRequired: boolean;
  welcomePoints: number;
  joinEnabled: boolean;
  isActive: boolean;
  earnFromOrders?: boolean;
  pointsExpireMonths?: number | null;
}

export interface ProgramWithStats extends Program {
  cards_count: number;
  rewards: ProgramReward[];
}

export async function listPrograms(merchantId: string): Promise<ProgramWithStats[]> {
  const rows = await all<Record<string, unknown>>(
    `select p.*, (select count(*) from cards c where c.program_id = p.id and c.merchant_id = p.merchant_id) as cards_count
     from programs p
     where p.merchant_id = ?
     order by p.created_at asc`,
    [merchantId]
  );

  const rewards = await all<Record<string, unknown>>(
    'select * from program_rewards where merchant_id = ? order by sort_order asc, cost_points asc',
    [merchantId]
  );

  return rows.map((row) => {
    const program = mapProgram(row);
    return {
      ...program,
      cards_count: Number(row.cards_count ?? 0),
      rewards: rewards.filter((reward) => reward.program_id === program.id).map(mapReward),
    };
  });
}

export async function getProgramById(merchantId: string, programId: string): Promise<Program | null> {
  const row = await one<Record<string, unknown>>('select * from programs where id = ? and merchant_id = ?', [
    programId,
    merchantId,
  ]);
  return row ? mapProgram(row) : null;
}

export async function createProgram(
  merchantId: string,
  input: { name: string; type: 'stamps' | 'points' }
): Promise<string> {
  const id = newId();
  const time = ts();
  const slug = makeSlug(input.name);

  await run(
    `insert into programs (id, merchant_id, name, slug, description, type, currency_per_point, points_per_currency, stamps_required,
                           reward_title, reward_cost_points, logo_url, background_color, text_color, terms,
                           min_minutes_between_stamps, max_invoice_amount, invoice_required, welcome_points,
                           join_enabled, is_active, created_at, updated_at)
     values (?, ?, ?, ?, null, ?, 1, 1, ?, ?, 0, null, '#0f172a', '#ffffff', null, 30, null, 0, 0, 1, 1, ?, ?)`,
    [
      id,
      merchantId,
      input.name.trim(),
      slug,
      input.type,
      input.type === 'stamps' ? 8 : null,
      input.type === 'stamps' ? 'المكافأة' : null,
      time,
      time,
    ]
  );

  return id;
}

export async function updateProgram(merchantId: string, programId: string, input: ProgramInput): Promise<void> {
  await run(
    `update programs set name = ?, type = ?, reward_title = ?, reward_description = ?, stamps_required = ?,
                         currency_per_point = ?, points_per_currency = ?, reward_cost_points = ?, terms = ?,
                         background_color = ?, text_color = ?, min_minutes_between_stamps = ?, max_invoice_amount = ?,
                         invoice_required = ?, welcome_points = ?, join_enabled = ?, earn_from_orders = ?, points_expire_months = ?, is_active = ?, updated_at = ?
     where id = ? and merchant_id = ?`,
    [
      input.name,
      input.type,
      input.rewardTitle,
      input.rewardDescription,
      input.stampsRequired,
      input.currencyPerPoint,
      input.currencyPerPoint > 0 ? 1 / input.currencyPerPoint : 1,
      input.rewardCostPoints,
      input.terms,
      input.backgroundColor,
      input.textColor,
      input.minMinutesBetweenStamps,
      input.maxInvoiceAmount,
      input.invoiceRequired ? 1 : 0,
      input.welcomePoints,
      input.joinEnabled ? 1 : 0,
      input.earnFromOrders === false ? 0 : 1,
      input.pointsExpireMonths ?? null,
      input.isActive ? 1 : 0,
      ts(),
      programId,
      merchantId,
    ]
  );
  if (input.rewardGives !== undefined) {
    const [kind, item, section, value] = givesColumns(input.rewardGives);
    await run('update programs set reward_kind = ?, reward_item_id = ?, reward_section_id = ?, reward_value = ? where id = ? and merchant_id = ?', [
      kind,
      item,
      section,
      value,
      programId,
      merchantId,
    ]);
  }
}

export async function setProgramLogo(merchantId: string, programId: string, logoUrl: string | null): Promise<void> {
  const old = await one<{ logo_url: string | null }>('select logo_url from programs where id = ? and merchant_id = ?', [programId, merchantId]);
  await run('update programs set logo_url = ?, updated_at = ? where id = ? and merchant_id = ?', [
    logoUrl,
    ts(),
    programId,
    merchantId,
  ]);
  if (old?.logo_url && old.logo_url !== logoUrl) await releaseMedia(old.logo_url);
}

export async function deleteProgram(merchantId: string, programId: string): Promise<void> {
  const cards = await one<{ total: number }>(
    'select count(*) as total from cards where merchant_id = ? and program_id = ?',
    [merchantId, programId]
  );
  if (Number(cards?.total ?? 0) > 0) throw new RepoError('program_has_cards');

  const old = await one<{ logo_url: string | null }>('select logo_url from programs where id = ? and merchant_id = ?', [programId, merchantId]);
  await write([
    { sql: 'delete from program_rewards where program_id = ? and merchant_id = ?', params: [programId, merchantId] },
    { sql: 'delete from programs where id = ? and merchant_id = ?', params: [programId, merchantId] },
  ]);
  await releaseMedia(old?.logo_url);
}

export async function listProgramRewards(merchantId: string, programId: string): Promise<ProgramReward[]> {
  const rows = await all<Record<string, unknown>>(
    'select * from program_rewards where merchant_id = ? and program_id = ? order by sort_order asc, cost_points asc',
    [merchantId, programId]
  );
  return rows.map(mapReward);
}

export async function replaceProgramRewards(
  merchantId: string,
  programId: string,
  rows: { title: string; cost: number; description?: string | null; gives?: RewardGives }[]
): Promise<void> {
  const statements: { sql: string; params: (string | number | null)[] }[] = [
    { sql: 'delete from program_rewards where merchant_id = ? and program_id = ?', params: [merchantId, programId] },
  ];

  rows.forEach((row, index) => {
    const time = ts();
    statements.push({
      sql: `insert into program_rewards (id, merchant_id, program_id, title, cost_points, description, sort_order, is_active, created_at, updated_at,
                                         reward_kind, reward_item_id, reward_section_id, reward_value)
            values (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
      params: [newId(), merchantId, programId, row.title, row.cost, row.description ?? null, index, time, time, ...givesColumns(row.gives ?? null)],
    });
  });

  await write(statements);
}
