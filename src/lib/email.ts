/**
 * Sends the staff invite through Resend's REST API (free tier: 100 emails/day).
 * No SDK, no extra dependency. The key comes from the platform admin area
 * (or the RESEND_API_KEY environment variable), never from the browser.
 */
export async function sendInviteEmail(params: {
  to: string;
  merchantName: string;
  role: string;
  inviteUrl: string;
  locale: string;
  apiKey: string | null;
  fromEmail: string;
}) {
  const apiKey = params.apiKey || process.env.RESEND_API_KEY || '';
  const from = params.fromEmail || process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  if (!apiKey) return { sent: false as const, reason: 'no_key' as const };

  const isArabic = params.locale === 'ar';
  const subject = isArabic
    ? `دعوة للانضمام إلى ${params.merchantName}`
    : `Invitation to join ${params.merchantName}`;
  const text = isArabic
    ? `تمت دعوتك للانضمام إلى ${params.merchantName} بدور ${params.role}.\n\nافتح الرابط لتفعيل حسابك:\n${params.inviteUrl}\n\nلو مش متوقع الدعوة، تجاهل الرسالة.`
    : `You have been invited to join ${params.merchantName} as ${params.role}.\n\nOpen this link to activate your account:\n${params.inviteUrl}\n\nIf you did not expect this, ignore the email.`;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${params.merchantName} <${from}>`,
        to: [params.to],
        subject,
        text,
      }),
      // a stuck mail service must not keep the invite button spinning
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const detail = await res.text();
      return { sent: false as const, reason: 'api_error' as const, detail: detail.slice(0, 300) };
    }
    return { sent: true as const };
  } catch (error) {
    return { sent: false as const, reason: 'network' as const, detail: String(error).slice(0, 300) };
  }
}

export type SendResult =
  | { sent: true }
  | { sent: false; reason: 'no_key' | 'api_error' | 'network'; detail?: string };

/** Plain Resend send (the digest uses it). RESEND_API_URL exists so tests can point at a stub. */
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
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { sent: false, reason: 'api_error', detail: (await res.text()).slice(0, 300) };
    return { sent: true };
  } catch (error) {
    return { sent: false, reason: 'network', detail: String(error).slice(0, 300) };
  }
}
