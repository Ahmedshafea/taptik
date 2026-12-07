import nodemailer from 'nodemailer';
import { getPlatformSetting } from './repo';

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
