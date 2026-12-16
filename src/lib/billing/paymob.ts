import crypto from 'node:crypto';
import { nowIso, one, run } from '../db';
import { openSetting, sealSetting } from '../secret-box';
import { forgetPlatformSettings, getPlatformSetting } from '../repo';

/**
 * Paymob (Accept) helpers. Everything here follows Paymob's published docs:
 *  - Intention API:      POST {base}/v1/intention/  with  Authorization: Token <secret key>
 *    https://developers.paymob.com/paymob-docs/developers/intention-apis/create-intention
 *  - Hosted checkout:    {checkout}/?publicKey=..&clientSecret=..
 *    https://developers.paymob.com/paymob-docs/developers/checkout-experiences/unified-checkout-redirection
 *  - Transaction HMAC:   20 fields, SHA-512, hex, compared to ?hmac=
 *    https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback
 *  - Card token HMAC:    8 fields
 *    https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-for-card-tokens
 *  - Saved card (MIT):   intention on a MOTO integration, then POST {base}/api/acceptance/payments/pay
 *    https://developers.paymob.com/paymob-docs/developers/pay-with-saved-cards/mit
 *
 * Without the keys the app runs in TEST mode (see getPaymobConfig).
 */
export type PaymobMode = 'live' | 'test';

/** Platform setting: '1' collects subscriptions online through Paymob; anything else, by hand. */
export const PAYMOB_ENABLED_KEY = 'paymob_enabled';

export interface PaymobConfig {
  mode: PaymobMode;
  /** every value a real payment needs is saved */
  keysReady: boolean;
  /** the platform admin switched online collection on (PAYMOB_ENABLED_KEY) */
  enabled: boolean;
  apiKey: string | null;
  publicKey: string | null;
  cardIntegration: number | null;
  walletIntegration: number | null;
  motoIntegration: number | null;
  iframeId: string | null;
  hmacSecret: string | null;
  billingMode: 'link' | 'saved_card';
  baseUrl: string;
}

const intOrNull = (v: string | null) => (v && /^\d+$/.test(v.trim()) ? Number(v.trim()) : null);

export async function getPaymobConfig(): Promise<PaymobConfig> {
  const get = getPlatformSetting;
  const apiKey = await get('paymob_api_key');
  const publicKey = await get('paymob_public_key');
  const card = intOrNull(await get('paymob_integration_id'));
  const wallet = intOrNull(await get('paymob_wallet_integration_id'));
  const moto = intOrNull(await get('paymob_moto_integration_id'));
  const iframeId = await get('paymob_iframe_id');
  const hmacSecret = await get('paymob_hmac_secret');
  const rawMode = ((await get('paymob_billing_mode')) ?? 'link').trim();
  const baseUrl = (process.env.PAYMOB_BASE_URL || (await get('paymob_base_url')) || 'https://accept.paymob.com').replace(/\/+$/, '');

  // live only when every value a real payment needs is present AND the admin switched it on;
  // off, subscriptions are paid by hand through payment requests
  const keysReady = Boolean(apiKey && hmacSecret && (card || wallet) && (publicKey || iframeId));
  const enabled = (await get(PAYMOB_ENABLED_KEY)) === '1';
  const live = keysReady && enabled;
  return {
    mode: live ? 'live' : 'test',
    keysReady,
    enabled,
    apiKey,
    publicKey,
    cardIntegration: card,
    walletIntegration: wallet,
    motoIntegration: moto,
    iframeId,
    hmacSecret,
    // the safe default is the payment link; saved cards only when asked for
    billingMode: rawMode === 'saved_card' ? 'saved_card' : 'link',
    baseUrl,
  };
}

/** Locally generated secret for test mode, created once and kept in platform_settings. */
export async function getTestHmacSecret(): Promise<string> {
  // read straight from the table: a short-lived cached copy could miss a secret
  // another instance has just created and make a second one
  const stored = await one<{ value: string | null }>('select value from platform_settings where key = ?', [
    'paymob_test_hmac_secret',
  ]);
  const existing = openSetting(stored?.value ?? null);
  if (existing && existing.trim() !== '') return existing;
  const secret = crypto.randomBytes(32).toString('hex');
  const exists = await one('select key from platform_settings where key = ?', ['paymob_test_hmac_secret']);
  if (exists) {
    await run('update platform_settings set value = ?, updated_at = ? where key = ?', [sealSetting(secret), nowIso(), 'paymob_test_hmac_secret']);
  } else {
    await run(
      'insert into platform_settings (key, label, value, is_secret, updated_at) values (?, ?, ?, 1, ?)',
      ['paymob_test_hmac_secret', 'Paymob TEST-mode HMAC secret (generated locally, only used with no live keys)', sealSetting(secret), nowIso()]
    );
  }
  forgetPlatformSettings();
  return secret;
}

export async function activeHmacSecret(cfg: PaymobConfig): Promise<string> {
  return cfg.mode === 'live' ? (cfg.hmacSecret as string) : getTestHmacSecret();
}

/* ------------------------------------------------------------------ HMAC */

type Json = Record<string, unknown>;
const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const dig = (o: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((acc, key) => (acc && typeof acc === 'object' ? (acc as Json)[key] : undefined), o);

/** Transaction "Processed" callback (POST): fields of `obj`, in Paymob's documented order. */
export const TRANSACTION_HMAC_FIELDS = [
  'amount_cents',
  'created_at',
  'currency',
  'error_occured',
  'has_parent_transaction',
  'id',
  'integration_id',
  'is_3d_secure',
  'is_auth',
  'is_capture',
  'is_refunded',
  'is_standalone_payment',
  'is_voided',
  'order.id',
  'owner',
  'pending',
  'source_data.pan',
  'source_data.sub_type',
  'source_data.type',
  'success',
] as const;

export const TOKEN_HMAC_FIELDS = ['card_subtype', 'created_at', 'email', 'id', 'masked_pan', 'merchant_id', 'order_id', 'token'] as const;

export function hmacString(obj: unknown, fields: readonly string[]): string {
  return fields.map((f) => text(dig(obj, f))).join('');
}

export function computeHmac(data: string, secret: string): string {
  return crypto.createHmac('sha512', secret).update(data).digest('hex');
}

export function verifyHmac(data: string, secret: string, received: string | null | undefined): boolean {
  if (!secret || !received) return false;
  const a = Buffer.from(computeHmac(data, secret));
  const b = Buffer.from(String(received).toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ------------------------------------------------------------------- API */

/** How long a call to Paymob may take before it counts as failed. */
const PAYMOB_TIMEOUT_MS = 15_000;

export class PaymobError extends Error {
  constructor(message: string, public status = 0, public body = '') {
    super(message);
    this.name = 'PaymobError';
  }
}

export interface Intention {
  clientSecret: string;
  orderId: string;
  paymentKey: string | null;
  raw: unknown;
}

export async function createIntention(
  cfg: PaymobConfig,
  input: {
    amountCents: number;
    currency: string;
    reference: string;
    methods: number[];
    description: string;
    billing: { firstName: string; lastName: string; email: string; phone: string };
    notificationUrl: string | null;
    redirectUrl: string | null;
  }
): Promise<Intention> {
  if (!cfg.apiKey) throw new PaymobError('no_api_key');
  const body = {
    amount: input.amountCents,
    currency: input.currency,
    payment_methods: input.methods,
    items: [{ name: input.description, amount: input.amountCents, description: input.description, quantity: 1 }],
    billing_data: {
      first_name: input.billing.firstName,
      last_name: input.billing.lastName,
      email: input.billing.email,
      phone_number: input.billing.phone,
      street: 'NA',
      building: 'NA',
      floor: 'NA',
      apartment: 'NA',
      city: 'NA',
      country: 'EGY',
      state: 'NA',
    },
    special_reference: input.reference,
    ...(input.notificationUrl ? { notification_url: input.notificationUrl } : {}),
    ...(input.redirectUrl ? { redirection_url: input.redirectUrl } : {}),
  };
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/v1/intention/`, {
      method: 'POST',
      headers: { Authorization: `Token ${cfg.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // a stalled Paymob must not hold the checkout page (or the renewal run) until the function is killed
      signal: AbortSignal.timeout(PAYMOB_TIMEOUT_MS),
    });
  } catch (e) {
    throw new PaymobError(`network: ${e instanceof Error ? e.message : String(e)}`);
  }
  const raw = await res.text();
  if (!res.ok) throw new PaymobError(`intention ${res.status}`, res.status, raw.slice(0, 400));
  const json = JSON.parse(raw) as {
    client_secret?: string;
    intention_order_id?: number | string;
    id?: string;
    payment_keys?: { key?: string }[];
  };
  if (!json.client_secret) throw new PaymobError('intention: no client_secret', res.status, raw.slice(0, 400));
  return {
    clientSecret: json.client_secret,
    orderId: String(json.intention_order_id ?? json.id ?? ''),
    paymentKey: json.payment_keys?.[0]?.key ?? null,
    raw: json,
  };
}

export function checkoutUrl(cfg: PaymobConfig, intention: Intention): string | null {
  if (cfg.publicKey) {
    const base = (process.env.PAYMOB_CHECKOUT_URL || 'https://eg.checkout.paymob.com').replace(/\/+$/, '');
    return `${base}/?publicKey=${encodeURIComponent(cfg.publicKey)}&clientSecret=${encodeURIComponent(intention.clientSecret)}`;
  }
  if (cfg.iframeId && intention.paymentKey) {
    return `${cfg.baseUrl}/api/acceptance/iframes/${encodeURIComponent(cfg.iframeId)}?payment_token=${encodeURIComponent(intention.paymentKey)}`;
  }
  return null;
}

/** Merchant-initiated charge of a saved card token (needs a MOTO integration). */
export async function chargeSavedCard(cfg: PaymobConfig, token: string, paymentKey: string): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetch(`${cfg.baseUrl}/api/acceptance/payments/pay`, {
    method: 'POST',
    headers: { Authorization: `Token ${cfg.apiKey ?? ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: { identifier: token, subtype: 'TOKEN' }, payment_token: paymentKey }),
    signal: AbortSignal.timeout(PAYMOB_TIMEOUT_MS),
  });
  const body = (await res.text()).slice(0, 400);
  return { ok: res.ok, status: res.status, body };
}

