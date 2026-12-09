import nodemailer from 'nodemailer';
import { getPlatformSetting } from './repo';
import { clock12 } from './hours';
import { isValidEmail, normalizeEmail } from './security';
import { productName } from './product';

/**
 * Outgoing email. Two providers, chosen from the platform admin settings
 * (or the matching environment variables):
 *
 *  - SMTP, e.g. a Gmail account with an app password. Works today with no
 *    domain of our own: mail goes out from that Gmail address.
 *      smtp_user / SMTP_USER   the full address (also the sender)
 *      smtp_pass / SMTP_PASS   the app password
 *      smtp_host / SMTP_HOST   default smtp.gmail.com
 *      smtp_port / SMTP_PORT   default 465 (TLS)
 *  - Resend, once a domain is verified there.
 *      resend_api_key / RESEND_API_KEY, resend_from_email / RESEND_FROM_EMAIL
 *
 * SMTP wins when both are set. Nothing here is ever sent to the browser.
 */

export type SendResult =
  | { sent: true }
  | { sent: false; reason: 'no_key' | 'api_error' | 'network'; detail?: string };

export type MailProvider = { kind: 'smtp'; user: string; host: string } | { kind: 'resend'; from: string } | null;

async function setting(key: string, env: string): Promise<string | null> {
  return ((await getPlatformSetting(key)) || process.env[env] || '').trim() || null;
}

async function smtpConfig() {
  const user = await setting('smtp_user', 'SMTP_USER');
  // Gmail shows app passwords in groups of four with spaces
  const pass = (await setting('smtp_pass', 'SMTP_PASS'))?.replace(/\s+/g, '') ?? null;
  if (!user || !pass) return null;
  const host = (await setting('smtp_host', 'SMTP_HOST')) || 'smtp.gmail.com';
  const port = Number((await setting('smtp_port', 'SMTP_PORT')) || 465);
  return { user, pass, host, port };
}

/** Which provider would send right now (for the admin screen). */
export async function mailProvider(): Promise<MailProvider> {
  const smtp = await smtpConfig();
  if (smtp) return { kind: 'smtp', user: smtp.user, host: smtp.host };
  const key = await setting('resend_api_key', 'RESEND_API_KEY');
  if (key) return { kind: 'resend', from: (await setting('resend_from_email', 'RESEND_FROM_EMAIL')) || 'onboarding@resend.dev' };
  return null;
}

/**
 * Sends one email with whichever provider is set up. `senderName` is shown as
 * the From name (the address itself is the provider's).
 */
export async function deliverMail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  senderName?: string;
}): Promise<SendResult> {
  const name = (params.senderName ?? '').replace(/[<>"\r\n]/g, '').trim();
  const smtp = await smtpConfig();
  if (smtp) {
    try {
      const transport = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: { user: smtp.user, pass: smtp.pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      await transport.sendMail({
        from: name ? { name, address: smtp.user } : smtp.user,
        to: params.to,
        subject: params.subject,
        text: params.text,
        ...(params.html ? { html: params.html } : {}),
      });
      return { sent: true };
    } catch (error) {
      const detail = String((error as Error).message ?? error).slice(0, 300);
      // a wrong password is a settings problem, not the network
      return { sent: false, reason: /auth|credentials|535|534/i.test(detail) ? 'api_error' : 'network', detail };
    }
  }

  const apiKey = await setting('resend_api_key', 'RESEND_API_KEY');
  if (!apiKey) return { sent: false, reason: 'no_key' };
  const from = (await setting('resend_from_email', 'RESEND_FROM_EMAIL')) || 'onboarding@resend.dev';
  return sendEmail({
    to: params.to,
    from: name ? `${name} <${from}>` : from,
    subject: params.subject,
    text: params.text,
    html: params.html,
    apiKey,
  });
}

/** Staff invite in the inviter's language. */
export async function sendInviteEmail(params: {
  to: string;
  merchantName: string;
  role: string;
  inviteUrl: string;
  locale: string;
}): Promise<SendResult> {
  const isArabic = params.locale === 'ar';
  const subject = isArabic ? `دعوة للانضمام إلى ${params.merchantName}` : `Invitation to join ${params.merchantName}`;
  const text = isArabic
    ? `تمت دعوتك للانضمام إلى ${params.merchantName} بدور ${params.role}.\n\nافتح الرابط واختار كلمة المرور بتاعتك:\n${params.inviteUrl}\n\nلو مش متوقع الدعوة، تجاهل الرسالة.`
    : `You have been invited to join ${params.merchantName} as ${params.role}.\n\nOpen this link and choose your password:\n${params.inviteUrl}\n\nIf you did not expect this, ignore the email.`;
  return deliverMail({ to: params.to, subject, text, senderName: params.merchantName });
}

/** Plain Resend send. RESEND_API_URL exists so tests can point at a stub. */
export async function sendEmail(params: {
  to: string;
  from: string;
  subject: string;
  text: string;
  html?: string;
  apiKey: string | null;
}): Promise<SendResult> {
  const apiKey = params.apiKey || process.env.RESEND_API_KEY || '';
  if (!apiKey) return { sent: false, reason: 'no_key' };
  try {
    const res = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: params.from,
        to: [params.to],
        subject: params.subject,
        text: params.text,
        ...(params.html ? { html: params.html } : {}),
      }),
      // a stuck mail service must not keep a button spinning
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { sent: false, reason: 'api_error', detail: (await res.text()).slice(0, 300) };
    return { sent: true };
  } catch (error) {
    return { sent: false, reason: 'network', detail: String(error).slice(0, 300) };
  }
}

/* ------------------------------------------------------------------ Brevo */

/**
 * Brevo's transactional API, the provider the booking confirmation uses. It
 * needs no domain of our own: a verified sender address is enough.
 *   brevo_api_key / BREVO_API_KEY        the v3 API key
 *   brevo_from_email / BREVO_FROM_EMAIL  the verified sender
 *
 * The key is read from the platform settings or the environment, never from
 * code, and is only ever sent to Brevo's own endpoint.
 */
const BREVO_DEFAULT_FROM = 'ahmed@amsvaservices.com';

async function brevoConfig(): Promise<{ key: string; from: string } | null> {
  const key = await setting('brevo_api_key', 'BREVO_API_KEY');
  if (!key) return null;
  const from = (await setting('brevo_from_email', 'BREVO_FROM_EMAIL')) || BREVO_DEFAULT_FROM;
  return { key, from };
}

/** Nothing a shop or a guest typed may carry a line break into a mail header. */
function cleanHeader(value: string): string {
  return value.replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendViaBrevo(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  senderName?: string;
}): Promise<SendResult> {
  const config = await brevoConfig();
  if (!config) return { sent: false, reason: 'no_key' };

  const to = normalizeEmail(params.to);
  if (!isValidEmail(to)) return { sent: false, reason: 'api_error', detail: 'invalid recipient' };

  try {
    const res = await fetch(process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: config.from, name: cleanHeader(params.senderName ?? '') || 'TapTik' },
        to: [{ email: to }],
        subject: cleanHeader(params.subject),
        textContent: params.text,
        htmlContent: params.html,
      }),
      // a stuck mail service must not keep the guest waiting on their booking
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { sent: false, reason: 'api_error', detail: (await res.text()).slice(0, 300) };
    return { sent: true };
  } catch (error) {
    return { sent: false, reason: 'network', detail: String(error).slice(0, 300) };
  }
}

/* ------------------------------------------------- the booking confirmation */

export interface BookingEmailInput {
  to: string;
  shopName: string;
  branchName: string;
  reference: string;
  /** The shop's own day, "YYYY-MM-DD", and wall clock, "HH:MM". */
  day: string;
  time: string;
  partySize: number;
  /** pending, confirmed, seated, cancelled or no_show. */
  status: string;
  note?: string | null;
  /** The guest's own booking page, opened with its token. */
  url: string;
}

/**
 * The confirmation a guest gets after booking: what they booked, where, when,
 * their reference, and the link back to the page they can open any time. Arabic
 * first because the shops are Arabic-first, with a short English block under it
 * for a guest who reads that better.
 */
export function buildBookingEmail(input: BookingEmailInput): { subject: string; text: string; html: string } {
  const shop = cleanHeader(input.shopName);
  const branch = cleanHeader(input.branchName);
  const reference = cleanHeader(input.reference);
  const note = cleanHeader(input.note ?? '');

  const dayAr = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${input.day}T12:00:00Z`));
  const dayEn = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${input.day}T12:00:00Z`));
  const timeAr = clock12(input.time, 'ar');
  const timeEn = clock12(input.time, 'en');

  const confirmed = input.status === 'confirmed' || input.status === 'seated';
  const pending = input.status === 'pending';
  const lineAr = confirmed
    ? 'الترابيزة محجوزة باسمك، مستنيينك.'
    : pending
      ? 'استلمنا طلب الحجز، والمطعم هيراجع ويأكدلك في أقرب وقت.'
      : 'حالة الحجز اتغيرت. تقدر تشوف آخر حالة من الرابط تحت.';
  const lineEn = confirmed
    ? 'Your table is booked. We are expecting you.'
    : pending
      ? 'We have your request. The restaurant will confirm it shortly.'
      : 'The status of your booking changed. The link below shows the latest.';

  const subject = `${pending ? 'طلب حجزك' : 'حجزك'} في ${shop} — ${reference}`;

  const text = [
    `أهلاً،`,
    '',
    lineAr,
    '',
    `المكان: ${shop} — ${branch}`,
    `رقم الحجز: ${reference}`,
    `اليوم: ${dayAr}`,
    `الوقت: ${timeAr}`,
    `عدد الأفراد: ${input.partySize}`,
    ...(note ? [`ملاحظتك: ${note}`] : []),
    '',
    `تقدر تراجع الحجز في أي وقت من الرابط:`,
    input.url,
    '',
    'خلي رقم الحجز معاك، هتحتاجه لو حبيت تعدل أو تلغي.',
    '',
    '————————————',
    '',
    `${shop} — ${branch}`,
    lineEn,
    `Reference: ${reference}`,
    `${dayEn} · ${timeEn} · ${input.partySize} guests`,
    `Review your booking any time: ${input.url}`,
    '',
    'This message was sent because a table was booked at this restaurant.',
  ].join('\n');

  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 0;color:#6b7280;font-size:13px">${escapeHtml(label)}</td>` +
    `<td style="padding:6px 0;font-size:14px;font-weight:700;text-align:left" dir="ltr">${escapeHtml(value)}</td></tr>`;

  const html = `<!doctype html>
<html lang="ar" dir="rtl"><body style="margin:0;padding:24px;background:#f6f8f7;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#111827">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px">
  <p style="margin:0;font-size:13px;color:#6b7280">${escapeHtml(shop)} · ${escapeHtml(branch)}</p>
  <h1 style="margin:8px 0 4px;font-size:20px;line-height:1.5">${escapeHtml(lineAr)}</h1>
  <p style="margin:0 0 16px;font-size:13px;color:#6b7280">رقم الحجز <strong style="color:#111827;letter-spacing:0.15em">${escapeHtml(reference)}</strong></p>
  <table style="width:100%;border-collapse:collapse;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;margin:0 0 16px">
    ${row('اليوم', dayAr)}
    ${row('الوقت', timeAr)}
    ${row('عدد الأفراد', String(input.partySize))}
  </table>
  ${note ? `<p style="margin:0 0 16px;font-size:13px;background:#f3f4f6;border-radius:10px;padding:10px">ملاحظتك: ${escapeHtml(note)}</p>` : ''}
  <p style="margin:0 0 16px"><a href="${escapeHtml(input.url)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 18px;border-radius:12px">اعرض الحجز</a></p>
  <p style="margin:0 0 2px;font-size:12px;color:#6b7280">أو افتح الرابط:</p>
  <p dir="ltr" style="margin:0;font-size:12px;color:#6b7280;text-align:left;word-break:break-all">${escapeHtml(input.url)}</p>
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0">
  <div dir="ltr" style="text-align:left">
    <p style="margin:0 0 4px;font-size:14px;font-weight:700">${escapeHtml(lineEn)}</p>
    <p style="margin:0;font-size:13px;color:#6b7280">${escapeHtml(shop)} — ${escapeHtml(branch)}</p>
    <p style="margin:6px 0 0;font-size:13px">Reference <strong>${escapeHtml(reference)}</strong> · ${escapeHtml(dayEn)} · ${escapeHtml(timeEn)} · ${input.partySize} guests</p>
    <p style="margin:6px 0 0;font-size:12px;color:#6b7280;word-break:break-all">${escapeHtml(input.url)}</p>
  </div>
</div>
</body></html>`;

  return { subject, text, html };
}

/**
 * Sends the guest their confirmation, through Brevo only. The booking form is
 * public, so whoever fills it chooses the address: these mails never go out
 * through the platform's own mailbox (the one that sends sign-up, password and
 * receipt emails), never carry text the guest typed, and go out under the
 * platform's name, not a name a shop picked. Without a Brevo key nothing is
 * sent and the booking page alone confirms the booking. Never throws.
 */
export async function sendBookingConfirmation(input: BookingEmailInput): Promise<SendResult> {
  const { subject, text, html } = buildBookingEmail({ ...input, note: null });
  return sendViaBrevo({ to: input.to, subject, text, html, senderName: await productName('ar') });
}
