import { all, newId, nowIso, one, run } from '../db';
import { appBaseUrl, getWalletState, publicBaseUrl, type WalletConfig } from './config';
import {
  buildLoyaltyClass,
  buildLoyaltyObject,
  buildObjectPatch,
  classIdFor,
  objectIdFor,
  type WalletCard,
  type WalletMerchant,
  type WalletProgram,
} from './builders';
import { insertClass, insertObject, patchClass, patchObject, WalletApiError } from './google';
import { joinPath } from '../slug';

/**
 * Wallet sync never touches the cashier's path: the operation only writes a row
 * to wallet_sync_queue, and this module drains it afterwards (or from the admin
 * "retry now" button / `npm run wallet:sync`). Every failure is recorded, never
 * thrown at the person at the counter.
 */

const MAX_ATTEMPTS = 8;
const BACKOFF_MINUTES = [1, 5, 15, 30, 60, 120, 240, 480];

export function backoffIso(attempts: number): string {
  const minutes = BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length - 1)];
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

interface CardContext {
  card: WalletCard & { merchant_id: string; program_id: string; wallet_object_id: string | null };
  program: WalletProgram;
  merchant: WalletMerchant & { logo_url: string | null };
}

async function loadCardContext(cardId: string): Promise<CardContext | null> {
  const row = await one<Record<string, unknown>>(
    `select c.id, c.merchant_id, c.program_id, c.card_number, c.card_code, c.points, c.stamps,
            c.wallet_object_id, cu.full_name as customer_name,
            p.name as program_name, p.type as program_type, p.background_color, p.text_color,
            p.reward_title, p.stamps_required, p.reward_cost_points, p.slug as program_slug,
            m.name as merchant_name, m.country, m.currency, m.logo_url
     from cards c
     join customers cu on cu.id = c.customer_id and cu.merchant_id = c.merchant_id
     join programs p on p.id = c.program_id and p.merchant_id = c.merchant_id
     join merchants m on m.id = c.merchant_id
     where c.id = ?`,
    [cardId]
  );
  if (!row) return null;

  return {
    card: {
      id: String(row.id),
      merchant_id: String(row.merchant_id),
      program_id: String(row.program_id),
      card_number: String(row.card_number),
      card_code: String(row.card_code),
      points: Number(row.points ?? 0),
      stamps: Number(row.stamps ?? 0),
      customer_name: String(row.customer_name ?? ''),
      wallet_object_id: (row.wallet_object_id as string) ?? null,
    },
    program: {
      id: String(row.program_id),
      name: String(row.program_name ?? ''),
      type: String(row.program_type ?? 'points'),
      background_color: String(row.background_color ?? '#0f172a'),
      text_color: String(row.text_color ?? '#ffffff'),
      reward_title: (row.reward_title as string) ?? null,
      stamps_required: row.stamps_required === null || row.stamps_required === undefined ? null : Number(row.stamps_required),
      reward_cost_points: Number(row.reward_cost_points ?? 0),
      slug: (row.program_slug as string) ?? null,
    },
    merchant: {
      id: String(row.merchant_id),
      name: String(row.merchant_name ?? ''),
      country: String(row.country ?? ''),
      currency: String(row.currency ?? ''),
      logo_url: (row.logo_url as string) ?? null,
    },
  };
}

/** Hero image for the current stamp count; only when Google can reach the base. */
export function heroImageUrl(base: string | null, program: WalletProgram, card: WalletCard): string | null {
  if (!base) return null;
  if (program.type !== 'stamps') return null;
  return `${base}/api/wallet/stamp?program=${encodeURIComponent(program.id)}&count=${card.stamps}`;
}

function logoUrlFor(base: string, program: WalletProgram, merchant: CardContext['merchant']): string {
  if (merchant.logo_url && /^https?:\/\//i.test(merchant.logo_url)) return merchant.logo_url;
  return `${base}/api/wallet/logo?program=${encodeURIComponent(program.id)}`;
}

async function recordPass(input: {
  merchantId: string;
  cardId: string;
  classId: string;
  objectId: string;
  status: 'pending' | 'active' | 'failed';
  error?: string | null;
}) {
  const existing = await one<{ id: string }>(
    "select id from wallet_passes where merchant_id = ? and card_id = ? and platform = 'google'",
    [input.merchantId, input.cardId]
  );
  const time = nowIso();
  if (existing) {
    await run(
      `update wallet_passes set class_id = ?, object_id = ?, status = ?, sync_status = ?, last_error = ?,
                                synced_at = ?, last_pushed_at = ?, updated_at = ?
       where id = ?`,
      [
        input.classId,
        input.objectId,
        input.status === 'active' ? 'active' : 'pending',
        input.status,
        input.error ?? null,
        input.status === 'active' ? time : null,
        input.status === 'active' ? time : null,
        time,
        existing.id,
      ]
    );
    return;
  }
  await run(
    `insert into wallet_passes (id, merchant_id, card_id, platform, serial_number, pass_type_id, auth_token,
                                status, sync_status, class_id, object_id, last_error, synced_at, last_pushed_at,
                                created_at, updated_at)
     values (?, ?, ?, 'google', ?, null, null, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      input.merchantId,
      input.cardId,
      input.objectId,
      input.status === 'active' ? 'active' : 'pending',
      input.status,
      input.classId,
      input.objectId,
      input.error ?? null,
      input.status === 'active' ? time : null,
      input.status === 'active' ? time : null,
      time,
      time,
    ]
  );
}

export interface SyncResult {
  ok: boolean;
  skipped?: 'not_configured' | 'local_base_url' | 'not_found';
  error?: string;
}

/** Create or update the LoyaltyClass for a program. */
/** The program's LoyaltyClass as Google wants it, or null when the program is gone. */
export async function programClassBody(merchantId: string, programId: string, base: string): Promise<Record<string, unknown> | null> {
  const state = await getWalletState();
  if (!state.configured) return null;
  const row = await one<Record<string, unknown>>(
    `select p.id, p.name, p.type, p.background_color, p.text_color, p.reward_title, p.stamps_required,
            p.reward_cost_points, p.slug, m.id as merchant_id, m.name as merchant_name, m.country,
            m.currency, m.logo_url
     from programs p join merchants m on m.id = p.merchant_id
     where p.id = ? and p.merchant_id = ?`,
    [programId, merchantId]
  );
  if (!row) return null;

  const program: WalletProgram = {
    id: String(row.id),
    name: String(row.name),
    type: String(row.type),
    background_color: String(row.background_color ?? '#0f172a'),
    text_color: String(row.text_color ?? '#ffffff'),
    reward_title: (row.reward_title as string) ?? null,
    stamps_required: row.stamps_required === null || row.stamps_required === undefined ? null : Number(row.stamps_required),
    reward_cost_points: Number(row.reward_cost_points ?? 0),
    slug: (row.slug as string) ?? null,
  };
  const merchant: CardContext['merchant'] = {
    id: String(row.merchant_id),
    name: String(row.merchant_name ?? ''),
    country: String(row.country ?? ''),
    currency: String(row.currency ?? ''),
    logo_url: (row.logo_url as string) ?? null,
  };

  const body = buildLoyaltyClass({
    issuerId: state.config.issuerId,
    program,
    merchant,
    logoUrl: logoUrlFor(base, program, merchant),
    joinUrl: program.slug ? `${base}${joinPath(program.slug)}` : null,
  });
  return body;
}

export async function syncProgramClass(merchantId: string, programId: string): Promise<SyncResult> {
  const state = await getWalletState();
  if (!state.configured) return { ok: false, skipped: 'not_configured' };

  const base = publicBaseUrl();
  if (!base) {
    await run(
      `update programs set wallet_class_status = 'failed', wallet_class_error = ? where id = ? and merchant_id = ?`,
      ['APP_BASE_URL must be a public https URL: Google fetches the class logo itself', programId, merchantId]
    );
    return { ok: false, skipped: 'local_base_url' };
  }

  const body = await programClassBody(merchantId, programId, base);
  if (!body) return { ok: false, skipped: 'not_found' };
  const id = String(body.id);

  try {
    try {
      await insertClass(state.config, body);
    } catch (error) {
      // 409 = it already exists, so this is an update
      if (error instanceof WalletApiError && error.status === 409) {
        await patchClass(state.config, id, body);
      } else {
        throw error;
      }
    }
    await run(
      `update programs set wallet_class_id = ?, wallet_class_status = 'synced', wallet_class_error = null,
                           wallet_class_synced_at = ? where id = ? and merchant_id = ?`,
      [id, nowIso(), programId, merchantId]
    );
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await run(
      `update programs set wallet_class_id = ?, wallet_class_status = 'failed', wallet_class_error = ?,
                           wallet_class_synced_at = ? where id = ? and merchant_id = ?`,
      [id, message.slice(0, 500), nowIso(), programId, merchantId]
    );
    return { ok: false, error: message };
  }
}

/**
 * The function the brief names: push the card's current state to Google.
 * Creates the object the first time, PATCHes it after that.
 */
export async function updateWalletPass(cardId: string): Promise<SyncResult> {
  const state = await getWalletState();
  if (!state.configured) return { ok: false, skipped: 'not_configured' };

  const context = await loadCardContext(cardId);
  if (!context) return { ok: false, skipped: 'not_found' };

  // localhost or a private address: Google cannot fetch images from it, so the
  // object is pushed without heroImage (heroImageUrl returns null for a null base)
  const base = publicBaseUrl();

  const hero = heroImageUrl(base, context.program, context.card);
  const objectId = objectIdFor(state.config.issuerId, cardId);
  const classId = classIdFor(state.config.issuerId, context.program.id);

  // A card needs its program's class at Google first. A program saved before
  // Wallet was set up has none yet, so it is made here on the card's first push.
  // Google already holds this object (a first push that half-succeeded, a retry
  // after the card row lost its id, or a pass saved from a JWT): the create is a
  // no-op there and answers 409, so the object is adopted and updated instead.
  // Otherwise the card sits in a permanent "already exists" retry loop.
  const adoptExistingObject = async () => {
    const patch = buildObjectPatch({
      program: context.program,
      card: context.card,
      heroImageUrl: hero,
      hadHeroImage: false,
    });
    await patchObject(state.config, objectId, patch);
  };

  const insertOnce = async (body: Record<string, unknown>) => {
    try {
      await insertObject(state.config, body);
    } catch (error) {
      if (error instanceof WalletApiError && error.status === 409) {
        await adoptExistingObject();
        return;
      }
      throw error;
    }
  };

  const insertWithClass = async (body: Record<string, unknown>) => {
    try {
      await insertOnce(body);
    } catch (error) {
      if (!(error instanceof WalletApiError && error.status === 404)) throw error;
      const made = await syncProgramClass(context.card.merchant_id, context.program.id);
      if (!made.ok) throw new Error(`class for ${context.program.id}: ${made.error ?? made.skipped ?? 'not made'}`);
      await insertOnce(body);
    }
  };

  try {
    if (context.card.wallet_object_id) {
      const patch = buildObjectPatch({ program: context.program, card: context.card, heroImageUrl: hero, hadHeroImage: false });
      try {
        await patchObject(state.config, objectId, patch);
      } catch (error) {
        if (error instanceof WalletApiError && error.status === 404) {
          const body = buildLoyaltyObject({
            issuerId: state.config.issuerId,
            program: context.program,
            merchant: context.merchant,
            card: context.card,
            heroImageUrl: hero,
          });
          await insertWithClass(body);
        } else {
          throw error;
        }
      }
    } else {
      const body = buildLoyaltyObject({
        issuerId: state.config.issuerId,
        program: context.program,
        merchant: context.merchant,
        card: context.card,
        heroImageUrl: hero,
      });
      await insertWithClass(body);
      await run('update cards set wallet_object_id = ? where id = ? and merchant_id = ?', [
        objectId,
        cardId,
        context.card.merchant_id,
      ]);
    }

    await recordPass({ merchantId: context.card.merchant_id, cardId, classId, objectId, status: 'active' });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordPass({
      merchantId: context.card.merchant_id,
      cardId,
      classId,
      objectId,
      status: 'failed',
      error: message.slice(0, 500),
    });
    return { ok: false, error: message };
  }
}

export interface DrainResult {
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  errors: string[];
}

/** Drain due rows from wallet_sync_queue, with exponential backoff on failure. */
export async function drainWalletQueue(limit = 10): Promise<DrainResult> {
  const state = await getWalletState();
  const result: DrainResult = { processed: 0, succeeded: 0, failed: 0, skipped: 0, errors: [] };
  if (!state.configured) return result;

  const due = await all<{ id: string; card_id: string; attempts: number }>(
    `select id, card_id, attempts from wallet_sync_queue
     where status = 'queued' and (next_attempt_at is null or next_attempt_at <= ?)
     order by created_at asc limit ?`,
    [nowIso(), limit]
  );

  for (const row of due) {
    result.processed += 1;
    const outcome = await updateWalletPass(row.card_id);
    const time = nowIso();

    if (outcome.ok) {
      result.succeeded += 1;
      await run("update wallet_sync_queue set status = 'sent', last_error = null, updated_at = ? where id = ?", [time, row.id]);
      continue;
    }

    if (outcome.skipped === 'not_configured') {
      result.skipped += 1;
      continue;
    }

    const attempts = Number(row.attempts ?? 0) + 1;
    const message = (outcome.error ?? outcome.skipped ?? 'unknown').slice(0, 400);
    result.failed += 1;
    if (result.errors.length < 5) result.errors.push(message);
    await run(
      `update wallet_sync_queue set attempts = ?, last_error = ?, next_attempt_at = ?,
                                   status = ?, updated_at = ?
       where id = ?`,
      [attempts, message, backoffIso(attempts), attempts >= MAX_ATTEMPTS ? 'failed' : 'queued', time, row.id]
    );
  }

  return result;
}

/**
 * Put the rows that ran out of attempts back in the queue, for the admin
 * "retry now" button: a failure caused by a bug (the 409 above, for example)
 * is worth another run once the bug is gone.
 */
export async function requeueFailedPasses(): Promise<number> {
  const row = await one<{ n: number }>("select count(*) as n from wallet_sync_queue where status = 'failed'");
  await run(
    `update wallet_sync_queue set status = 'queued', attempts = 0, next_attempt_at = null, last_error = null, updated_at = ?
     where status = 'failed'`,
    [nowIso()]
  );
  return Number(row?.n ?? 0);
}

/** Admin summary: is it on, and what is stuck. */
export async function walletSummary() {
  const state = await getWalletState();
  const base = appBaseUrl();
  const counts = await one<Record<string, number>>(
    `select
       (select count(*) from wallet_sync_queue where status = 'queued') as queued,
       (select count(*) from wallet_sync_queue where status = 'failed') as failed,
       (select count(*) from wallet_sync_queue where status = 'sent') as sent,
       (select count(*) from wallet_passes where status = 'active') as passes,
       (select count(*) from programs where wallet_class_status = 'synced') as classes,
       (select count(*) from programs where wallet_class_status = 'failed') as class_failures`
  );
  const lastErrors = await all<{ card_id: string; last_error: string; attempts: number; created_at: string }>(
    `select card_id, last_error, attempts, created_at from wallet_sync_queue
     where last_error is not null order by created_at desc limit 5`
  );
  return {
    configured: state.configured,
    reason: state.configured ? null : state.reason,
    source: state.configured ? state.config.source : null,
    issuerId: state.configured ? state.config.issuerId : null,
    clientEmail: state.configured ? state.config.serviceAccount.client_email : null,
    baseUrl: base,
    baseIsPublic: publicBaseUrl() !== null,
    queued: Number(counts?.queued ?? 0),
    failed: Number(counts?.failed ?? 0),
    sent: Number(counts?.sent ?? 0),
    passes: Number(counts?.passes ?? 0),
    classes: Number(counts?.classes ?? 0),
    classFailures: Number(counts?.class_failures ?? 0),
    lastErrors,
  };
}

export type { WalletConfig };
