import { deliverMail } from '../email';
import { formatMoney } from '../format';
import { platformRecipients } from '../signup-notice';
import { socialLink } from '../socials';
import { ownerContact, publicBase } from './service';
import type { PaymentRequest, RequestMethod } from './requests';

/** The emails and the WhatsApp text around a payment request. Best effort: a mail that fails never stops the step. */

export const METHOD_AR: Record<RequestMethod, string> = {
  instapay: 'إنستاباي',
  vodafone: 'فودافون كاش',
  bank: 'تحويل بنكي',
  paypal: 'PayPal',
};

const base = async () => (await publicBase()).replace(/\/$/, '');

async function send(to: string[], subject: string, text: string): Promise<boolean> {
  let any = false;
  for (const address of to) {
    try {
      any = (await deliverMail({ to: address, subject, text })).sent || any;
    } catch (error) {
      console.warn('[pay-request mail]', (error as Error).message);
    }
  }
  return any;
}

/** The message the shop gets with the account to pay to, by email and on WhatsApp alike. */
export function detailsText(request: PaymentRequest): string {
  return [
    `أهلاً، دي بيانات دفع اشتراك ${request.merchant_name ?? ''} على TapTik:`,
    '',
    `المبلغ: ${formatMoney(request.amount, request.currency, 'ar')} (${request.months === 1 ? 'شهر' : `${request.months} شهور`})`,
    `طريقة الدفع: ${METHOD_AR[request.method]}`,
    request.pay_details ?? '',
    '',
    `اكتب الرقم المرجعي ${request.reference} في ملاحظة التحويل.`,
    'بعد ما تدفع، اكتب رقم العملية من صفحة الاشتراك علشان نفعّل الاشتراك.',
  ].join('\n');
}

/** A wa.me link from the platform admin's WhatsApp to the shop owner, with the details written in. */
export function detailsWhatsApp(request: PaymentRequest): string | null {
  const chat = socialLink('whatsapp', request.merchant_phone ?? '', request.merchant_country);
  return chat ? `${chat}?text=${encodeURIComponent(detailsText(request))}` : null;
}

export async function mailPlatformRequest(request: PaymentRequest, what: 'new' | 'submitted'): Promise<void> {
  const subject =
    what === 'new'
      ? `طلب دفع ${request.reference} من ${request.merchant_name}: محتاج بيانات ${METHOD_AR[request.method]}`
      : `${request.merchant_name} دفع ${request.reference}: محتاج تأكيد`;
  const text = [
    subject,
    `المبلغ: ${formatMoney(request.amount, request.currency, 'ar')} · ${request.months} شهر · ${METHOD_AR[request.method]}`,
    what === 'submitted' ? `رقم العملية: ${request.payer_ref ?? ''}${request.payer_note ? `\nملاحظة: ${request.payer_note}` : ''}` : '',
    '',
    `${await base()}/admin-console/pay-requests/${request.id}`,
  ].join('\n');
  await send(await platformRecipients(), subject, text);
}

export async function mailOwnerDetails(request: PaymentRequest): Promise<boolean> {
  const owner = await ownerContact(request.merchant_id);
  if (!owner?.email) return false;
  return send([owner.email], `بيانات دفع الاشتراك ${request.reference}`, `${detailsText(request)}\n\n${await base()}/billing`);
}

export async function mailOwnerRejected(request: PaymentRequest): Promise<void> {
  const owner = await ownerContact(request.merchant_id);
  if (!owner?.email) return;
  await send(
    [owner.email],
    `مقدرناش نأكد الدفعة ${request.reference}`,
    `مقدرناش نأكد دفعة الاشتراك ${request.reference}.\nالسبب: ${request.reject_reason ?? ''}\n\nتقدر تطلب الدفع من جديد من صفحة الاشتراك، أو ترد على الإيميل ده:\n${await base()}/billing`
  );
}
