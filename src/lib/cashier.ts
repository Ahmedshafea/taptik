import { heldOnCard } from './order-reward';
import { all, mutate, newId, nowIso, run, selectOne, withTransaction, type Tx } from './db';
import { verifyPassword } from './password';
import { refreshAlerts } from './alerts';
import { cashierBlockReason } from './billing/entitlements';

/**
 * The one server-side function that every cashier operation goes through.
 *
 * The brief asked for a Postgres function, but this app stores data in a local
 * SQLite file (sql.js), so the equivalent lives here: `performOperation` opens
 * a real transaction on the database file, runs every check in order, and only
 * commits when all of them pass. A rejected attempt rolls back and is written
 * to `cashier_attempts` in its own statement so the refusal is never lost.
 *
 * Checks, in order:
 *   1. the card belongs to the cashier's merchant
 *   2. the cashier is active and tied to a branch of that merchant
 *   3. the program is active and the card is not suspended/expired
 *   4. the minimum interval between stamps has not been violated
 *   5. the invoice number has not been used before in this merchant
 *   6. the amount is under the program maximum (or a manager approved it)
 *   7. for a redemption, the balance covers it
 */

export type OperationKind = 'earn' | 'redeem';

export interface CashierActor {
  merchantId: string;
  staffId: string;
  role: 'owner' | 'manager' | 'cashier';
  /** Chosen on the cashier screen by an owner or a manager with no fixed branch. Ignored for a cashier. */
  branchId?: string | null;
}

export interface EarnInput {
  cardId: string;
  amount: number;
  invoiceNumber?: string | null;
  note?: string | null;
  approval?: { email: string; password: string } | null;
}

export interface RedeemInput {
  cardId: string;
  rewardId?: string | null;
}

export interface OperationSummary {
  kind: OperationKind;
  transactionId: string;
  cardId: string;
  cardNumber: string;
  customerName: string;
  programType: string;
  points: number;
  stamps: number;
  welcomePoints: number;
  newPoints: number;
  newStamps: number;
  rewardTitle: string | null;
  rewardReady: boolean;
  approvedBy: string | null;
}

export type OperationResult =
  | { ok: true; summary: OperationSummary }
  | { ok: false; code: string; message: string; details: Record<string, string | number> };

class Refused extends Error {
  code: string;
  details: Record<string, string | number>;
  constructor(code: string, details: Record<string, string | number> = {}) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

const ARABIC: Record<string, (details: Record<string, string | number>) => string> = {
  card_not_found: () => 'الكارت مش موجود في المحل ده',
  card_not_active: () => 'الكارت موقوف أو منتهي، مش ممكن تسجل عليه',
  program_inactive: () => 'البرنامج متوقف حالياً',
  program_not_found: () => 'البرنامج مش موجود',
  not_allowed: () => 'حسابك مش مسموح له بالعملية دي',
  cashier_branch_required: () => 'حسابك مش مربوط بفرع، اطلب من المدير يربطه',
  branch_inactive: () => 'الفرع متوقف حالياً',
  too_soon: (d) => `لسه بدري على ختم جديد — فاضل ${d.minutesLeft} دقيقة`,
  branch_required: () => 'اختار الفرع الأول قبل تسجيل العملية',
  branch_foreign: () => 'الفرع ده مش تابع للمحل بتاعك',
  branch_not_found: () => 'الفرع مش موجود',
  invoice_required: () => 'رقم الفاتورة مطلوب في البرنامج ده',
  invoice_used: () => 'رقم الفاتورة ده مستخدم قبل كدة',
  needs_approval: (d) => `المبلغ أكبر من الحد (${d.maxAmount}) — محتاج موافقة مدير`,
  approval_invalid: () => 'بيانات المدير غلط أو مش من نفس المحل',
  amount_required: () => 'اكتب المبلغ الأول',
  amount_too_small: (d) => `المبلغ صغير — كل نقطة بـ ${d.per}`,
  not_enough_points: (d) => `النقاط مش كفاية — محتاج ${d.required} وعنده ${d.have}`,
  not_enough_stamps: (d) => `الأختام مش كفاية — محتاج ${d.required} وعنده ${d.have}`,
  reward_not_found: () => 'المكافأة مش موجودة',
  no_reward_configured: () => 'مفيش مكافأة متظبطة في البرنامج ده',
  empty_operation: () => 'مفيش حاجة تتسجل',
  subscription_blocked: () => 'الاشتراك منتهي، وتسجيل النقاط موقوف لحد التجديد. بيانات العملاء والأرصدة محفوظة.',
  plan_feature: () => 'الولاء مش ضمن باقتك الحالية. تقدر تضيفه من صفحة الاشتراك.',
};

export function failureMessage(code: string, details: Record<string, string | number> = {}): string {
  const build = ARABIC[code];
  return build ? build(details) : 'العملية اترفضت';
}

interface ProgramRow {
  id: string;
  type: string;
  currency_per_point: number;
  points_per_currency: number;
  stamps_required: number | null;
  reward_title: string | null;
  reward_cost_points: number;
  min_minutes_between_stamps: number;
  max_invoice_amount: number | null;
  invoice_required: number;
  welcome_points: number;
  is_active: number;
}

interface CardRow {
  id: string;
  card_number: string;
  customer_id: string;
  program_id: string;
  points: number;
  stamps: number;
  status: string;
  welcome_granted: number;
  customer_name: string;
}

async function queueWalletSync(db: Tx, merchantId: string, cardId: string, reason: string) {
  await mutate(
    db,
    `insert into wallet_sync_queue (id, merchant_id, card_id, platform, reason, status, created_at)
     values (?, ?, ?, 'google', ?, 'queued', ?)`,
    [newId(), merchantId, cardId, reason, nowIso()]
  );
}

function pointsPerUnit(program: ProgramRow): number {
  const perPoint = Number(program.currency_per_point);
  if (Number.isFinite(perPoint) && perPoint > 0) return perPoint;
  const perCurrency = Number(program.points_per_currency);
  if (Number.isFinite(perCurrency) && perCurrency > 0) return 1 / perCurrency;
  return 1;
}

async function runOperation(
  db: Tx,
  actor: CashierActor,
  kind: OperationKind,
  input: EarnInput | RedeemInput
): Promise<OperationSummary> {
  // 1. the cashier, and the branch they belong to
  const staff = await selectOne<{ id: string; role: string; branch_id: string | null; status: string }>(
    db,
    'select id, role, branch_id, status from staff where id = ? and merchant_id = ?',
    [actor.staffId, actor.merchantId]
  );
  if (!staff || staff.status !== 'active') throw new Refused('not_allowed');

  let branchId = staff.branch_id;
  if (staff.role === 'cashier') {
    if (!branchId) throw new Refused('cashier_branch_required');
    const branch = await selectOne<{ id: string; is_active: number }>(
      db,
      'select id, is_active from branches where id = ? and merchant_id = ?',
      [branchId, actor.merchantId]
    );
    if (!branch) throw new Refused('cashier_branch_required');
    if (!branch.is_active) throw new Refused('branch_inactive');
  } else if (branchId) {
    const branch = await selectOne<{ id: string }>(
      db,
      'select id from branches where id = ? and merchant_id = ? and is_active = 1',
      [branchId, actor.merchantId]
    );
    if (!branch) branchId = null;
  }

  // an owner or a manager without a fixed branch: use the branch picked on the screen, else the
  // only branch when there is exactly one, and never guess between several
  if (!branchId && staff.role !== 'cashier') {
    const chosen = actor.branchId ?? null;
    if (chosen) {
      const branch = await selectOne<{ id: string; merchant_id: string; is_active: number }>(
        db,
        'select id, merchant_id, is_active from branches where id = ?',
        [chosen]
      );
      if (!branch) throw new Refused('branch_not_found');
      if (branch.merchant_id !== actor.merchantId) throw new Refused('branch_foreign');
      if (!branch.is_active) throw new Refused('branch_inactive');
      branchId = chosen;
    } else {
      const active = await selectOne<{ id: string }>(
        db,
        'select id from branches where merchant_id = ? and is_active = 1 order by created_at asc limit 1',
        [actor.merchantId]
      );
      const count = await selectOne<{ total: number }>(
        db,
        'select count(*) as total from branches where merchant_id = ? and is_active = 1',
        [actor.merchantId]
      );
      if (Number(count?.total ?? 0) > 1) throw new Refused('branch_required');
      branchId = active?.id ?? null;
    }
  }

  // 2. the card, scoped to this merchant
  const card = await selectOne<CardRow>(
    db,
    `select c.id, c.card_number, c.customer_id, c.program_id, c.points, c.stamps, c.status,
            c.welcome_granted, cu.full_name as customer_name
     from cards c
     join customers cu on cu.id = c.customer_id and cu.merchant_id = c.merchant_id
     where c.id = ? and c.merchant_id = ?
     for update of c`,
    [input.cardId, actor.merchantId]
  );
  if (!card) throw new Refused('card_not_found');
  if (card.status !== 'active') throw new Refused('card_not_active');

  const program = await selectOne<ProgramRow>(
    db,
    `select id, type, currency_per_point, points_per_currency, stamps_required, reward_title,
            reward_cost_points, min_minutes_between_stamps, max_invoice_amount, invoice_required,
            welcome_points, is_active
     from programs where id = ? and merchant_id = ?`,
    [card.program_id, actor.merchantId]
  );
  if (!program) throw new Refused('program_not_found');
  if (!program.is_active) throw new Refused('program_inactive');

  const time = nowIso();
  const transactionId = newId();
  const isStamps = program.type === 'stamps';

  if (kind === 'earn') {
    const earn = input as EarnInput;
    const amount = Number(earn.amount);
    if (!Number.isFinite(amount) || amount < 0) throw new Refused('amount_required');
    const invoice = (earn.invoiceNumber ?? '').toString().trim();

    // 3. minimum interval on this card
    const interval = Number(program.min_minutes_between_stamps) || 0;
    if (interval > 0) {
      const last = await selectOne<{ created_at: string }>(
        db,
        `select created_at from transactions
         where merchant_id = ? and card_id = ? and type = 'earn'
         order by created_at desc limit 1`,
        [actor.merchantId, card.id]
      );
      if (last) {
        const elapsed = (Date.now() - Date.parse(last.created_at)) / 60000;
        if (elapsed < interval) {
          throw new Refused('too_soon', { minutesLeft: Math.max(1, Math.ceil(interval - elapsed)) });
        }
      }
    }

    // 4. invoice number
    if (program.invoice_required && !invoice) throw new Refused('invoice_required');
    if (invoice) {
      const used = await selectOne<{ id: string }>(
        db,
        'select id from transactions where merchant_id = ? and invoice_number = ?',
        [actor.merchantId, invoice]
      );
      if (used) throw new Refused('invoice_used');
    }

    // 5. amount ceiling, or a manager's approval
    let approvedBy: string | null = null;
    const max = program.max_invoice_amount === null ? null : Number(program.max_invoice_amount);
    if (max !== null && max > 0 && amount > max) {
      const approval = earn.approval;
      if (!approval || !approval.email || !approval.password) {
        throw new Refused('needs_approval', { maxAmount: max });
      }
      const manager = await selectOne<{ id: string; role: string; status: string; password_hash: string }>(
        db,
        `select s.id, s.role, s.status, u.password_hash
         from staff s join users u on u.id = s.user_id
         where s.merchant_id = ? and lower(s.email) = lower(?)`,
        [actor.merchantId, approval.email.trim()]
      );
      if (!manager || manager.status !== 'active') throw new Refused('approval_invalid');
      if (manager.role !== 'owner' && manager.role !== 'manager') throw new Refused('approval_invalid');
      if (!(await verifyPassword(approval.password, manager.password_hash))) throw new Refused('approval_invalid');
      approvedBy = manager.id;
    }

    // 6. what this purchase earns
    let points = 0;
    let stamps = 0;
    if (isStamps) {
      stamps = 1;
    } else {
      const per = pointsPerUnit(program);
      if (amount <= 0) throw new Refused('amount_required');
      points = Math.floor(amount / per);
      if (points < 1) throw new Refused('amount_too_small', { per });
    }

    const welcome = !card.welcome_granted && Number(program.welcome_points) > 0 ? Number(program.welcome_points) : 0;
    const newPoints = Number(card.points) + points + welcome;
    const newStamps = Number(card.stamps) + stamps;

    await mutate(
      db,
      `insert into transactions (id, merchant_id, card_id, branch_id, staff_id, type, amount, points,
                                 stamps, note, invoice_number, approved_by_staff_id, created_at,
                                 points_after, stamps_after)
       values (?, ?, ?, ?, ?, 'earn', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        transactionId,
        actor.merchantId,
        card.id,
        branchId,
        actor.staffId,
        amount,
        points + welcome,
        stamps,
        earn.note?.trim() || null,
        invoice || null,
        approvedBy,
        time,
        newPoints,
        newStamps,
      ]
    );
    await mutate(
      db,
      `update cards set points = ?, stamps = ?, balance = balance + ?, welcome_granted = 1,
                        last_visit_at = ?, updated_at = ?
       where id = ? and merchant_id = ?`,
      [newPoints, newStamps, amount, time, time, card.id, actor.merchantId]
    );
    await mutate(
      db,
      `update customers set total_visits = total_visits + 1, total_spent = total_spent + ?, updated_at = ?
       where id = ? and merchant_id = ?`,
      [amount, time, card.customer_id, actor.merchantId]
    );
    await queueWalletSync(db, actor.merchantId, card.id, 'earn');

    const required = isStamps ? Number(program.stamps_required ?? 0) : Number(program.reward_cost_points);
    return {
      kind: 'earn',
      transactionId,
      cardId: card.id,
      cardNumber: card.card_number,
      customerName: card.customer_name,
      programType: program.type,
      points: points + welcome,
      stamps,
      welcomePoints: welcome,
      newPoints,
      newStamps,
      rewardTitle: program.reward_title,
      rewardReady: required > 0 && (isStamps ? newStamps >= required : newPoints >= required),
      approvedBy,
    };
  }

  // ---- redemption -------------------------------------------------------
  let cost = 0;
  let rewardTitle = program.reward_title ?? null;

  // points or stamps a guest's open order holds for a reward can't be spent here too
  const held = await heldOnCard(card.id, db);
  if (isStamps) {
    cost = Number(program.stamps_required ?? 0);
    if (cost <= 0) throw new Refused('no_reward_configured');
    if (Number(card.stamps) - held.stamps < cost) {
      throw new Refused('not_enough_stamps', { required: cost, have: Number(card.stamps) - held.stamps });
    }
  } else {
    const requested = (input as RedeemInput).rewardId;
    if (requested) {
      const reward = await selectOne<{ id: string; title: string; cost_points: number }>(
        db,
        `select id, title, cost_points from program_rewards
         where id = ? and merchant_id = ? and program_id = ? and is_active = 1`,
        [requested, actor.merchantId, program.id]
      );
      if (!reward) throw new Refused('reward_not_found');
      cost = Number(reward.cost_points);
      rewardTitle = reward.title;
    } else {
      cost = Number(program.reward_cost_points);
    }
    if (cost <= 0) throw new Refused('no_reward_configured');
    if (Number(card.points) - held.points < cost) {
      throw new Refused('not_enough_points', { required: cost, have: Number(card.points) - held.points });
    }
  }

  const newPoints = isStamps ? Number(card.points) : Number(card.points) - cost;
  const newStamps = isStamps ? Number(card.stamps) - cost : Number(card.stamps);

  await mutate(
    db,
    `insert into transactions (id, merchant_id, card_id, branch_id, staff_id, type, amount, points,
                               stamps, note, created_at, points_after, stamps_after)
     values (?, ?, ?, ?, ?, 'redeem', 0, ?, ?, ?, ?, ?, ?)`,
    [
      transactionId,
      actor.merchantId,
      card.id,
      branchId,
      actor.staffId,
      isStamps ? 0 : -cost,
      isStamps ? -cost : 0,
      rewardTitle,
      time,
      newPoints,
      newStamps,
    ]
  );
  await mutate(
    db,
    `update cards set points = ?, stamps = ?, updated_at = ? where id = ? and merchant_id = ?`,
    [newPoints, newStamps, time, card.id, actor.merchantId]
  );
  await queueWalletSync(db, actor.merchantId, card.id, 'redeem');

  return {
    kind: 'redeem',
    transactionId,
    cardId: card.id,
    cardNumber: card.card_number,
    customerName: card.customer_name,
    programType: program.type,
    points: isStamps ? 0 : -cost,
    stamps: isStamps ? -cost : 0,
    welcomePoints: 0,
    newPoints,
    newStamps,
    rewardTitle,
    rewardReady: false,
    approvedBy: null,
  };
}

export async function performOperation(
  actor: CashierActor,
  kind: OperationKind,
  input: EarnInput | RedeemInput
): Promise<OperationResult> {
  let summary: OperationSummary | null = null;
  let refusal: Refused | null = null;

  // server-side subscription gate: past the grace period the cashier stops (data stays)
  const blocked = await cashierBlockReason(actor.merchantId);
  if (blocked) refusal = new Refused(blocked);

  try {
    if (refusal) throw refusal;
    summary = await withTransaction((db) => runOperation(db, actor, kind, input));
  } catch (error) {
    if (error instanceof Refused) refusal = error;
    else throw error;
  }

  if (refusal) {
    await recordAttempt(actor, kind, input, refusal);
    await refreshAlerts(actor.merchantId);
    return {
      ok: false,
      code: refusal.code,
      message: failureMessage(refusal.code, refusal.details),
      details: refusal.details,
    };
  }

  await refreshAlerts(actor.merchantId);
  return { ok: true, summary: summary as OperationSummary };
}

async function recordAttempt(
  actor: CashierActor,
  kind: OperationKind,
  input: EarnInput | RedeemInput,
  refusal: Refused
): Promise<void> {
  const card = await all<{ id: string }>('select id from cards where id = ? and merchant_id = ?', [
    input.cardId,
    actor.merchantId,
  ]);
  const staff = await all<{ branch_id: string | null }>(
    'select branch_id from staff where id = ? and merchant_id = ?',
    [actor.staffId, actor.merchantId]
  );
  const earn = input as EarnInput;
  await run(
    `insert into cashier_attempts (id, merchant_id, branch_id, staff_id, card_id, kind, amount,
                                   invoice_number, reason, created_at)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      actor.merchantId,
      staff[0]?.branch_id ?? null,
      actor.staffId,
      card[0]?.id ?? null,
      kind,
      kind === 'earn' ? Number(earn.amount) || 0 : 0,
      kind === 'earn' ? (earn.invoiceNumber ?? '').toString().trim() || null : null,
      refusal.code,
      nowIso(),
    ]
  );
}
