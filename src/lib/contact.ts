import { cache } from 'react';
import { getPlatformSetting } from './repo';
import { normaliseEmail, normalisePhone } from './contact-rules';
import { whatsappNumber } from './whatsapp';

export { normaliseEmail, normalisePhone } from './contact-rules';

/**
 * The public contact details: the address, phone and email a guest, a shop owner
 * or a payment provider's reviewer uses to reach us. They live in
 * `platform_settings`, edited from the platform admin, and every place that shows
 * them (landing footer, the app footer, the contact block on the legal pages)
 * reads them here, so one edit changes all of them at once.
 *
 * Empty or invalid values fall back to the defaults below, so a page never breaks
 * or shows a blank line.
 */
export const CONTACT_KEYS = {
  address: 'contact_address',
  phone: 'contact_phone',
  email: 'contact_email',
  whatsapp: 'contact_whatsapp',
} as const;

export const CONTACT_LABELS = {
  address: 'Contact address',
  phone: 'Contact phone',
  email: 'Contact email',
  whatsapp: 'Contact WhatsApp',
} as const;

/** The company's tax registration number, printed in the footer of every public page. */
export const TAX_REGISTRATION_NUMBER = '783076029';

export const DEFAULT_CONTACT = {
  address: 'الإسكندرية، مصر',
  phone: '01228160348',
  email: 'ahmed@amsvaservices.com',
  /** The number the home page's WhatsApp buttons open: the owner's, not the office line. */
  whatsapp: '01284887431',
} as const;

export interface ContactDetailsData {
  address: string;
  phone: string;
  email: string;
  whatsapp: string;
}

const readContact = cache(async (): Promise<ContactDetailsData> => {
  const [address, phone, email, whatsapp] = await Promise.all([
    getPlatformSetting(CONTACT_KEYS.address),
    getPlatformSetting(CONTACT_KEYS.phone),
    getPlatformSetting(CONTACT_KEYS.email),
    getPlatformSetting(CONTACT_KEYS.whatsapp),
  ]);
  return {
    address: (address ?? '').trim().slice(0, 200) || DEFAULT_CONTACT.address,
    phone: normalisePhone(phone ?? '') ?? DEFAULT_CONTACT.phone,
    email: normaliseEmail(email ?? '') ?? DEFAULT_CONTACT.email,
    whatsapp: normalisePhone(whatsapp ?? '') ?? DEFAULT_CONTACT.whatsapp,
  };
});

export const getContact = readContact;

/** A local 01x number as an international dialling link. */
export function contactPhoneHref(phone: string): string {
  return `tel:+20${phone.replace(/^0/, '')}`;
}

/** A local 01x number as a WhatsApp link, or '' when nothing usable is left. */
export function contactWhatsappHref(phone: string): string {
  const digits = whatsappNumber(phone);
  return digits ? `https://wa.me/${digits}` : '';
}
