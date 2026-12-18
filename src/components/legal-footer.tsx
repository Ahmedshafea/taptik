import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { contactPhoneHref, contactWhatsappHref, getContact, TAX_REGISTRATION_NUMBER } from '@/lib/contact';

/** One click to each legal page, from the landing footer, the app and the pages themselves. */
export async function LegalLinks({ className = '' }: { className?: string }) {
  const t = await getTranslations('landing.footer');
  const items = [
    { href: '/terms', label: t('terms') },
    { href: '/privacy', label: t('privacy') },
    { href: '/refunds', label: t('refunds') },
  ];
  return (
    <nav data-testid="legal-links" className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${className}`}>
      {items.map((item) => (
        <Link key={item.href} href={item.href} className="hover:underline">
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** The tax registration number, on the landing footer and the legal pages alike. */
export async function TaxNumber({ className = '' }: { className?: string }) {
  const t = await getTranslations('landing.footer');
  return (
    <p data-testid="tax-number" className={className}>
      {t('taxNumber')}:{' '}
      <span dir="ltr" className="num">
        {TAX_REGISTRATION_NUMBER}
      </span>
    </p>
  );
}

/** Address, phone and email from the platform settings, so it renders with no admin text written. */
export async function ContactDetails({ className = '' }: { className?: string }) {
  const t = await getTranslations('landing.footer');
  const contact = await getContact();
  return (
    <div data-testid="contact-details" className={`space-y-1 ${className}`}>
      <p className="font-medium">{t('contactTitle')}</p>
      <p>
        {t('address')}: {contact.address}
      </p>
      <p>
        {t('phone')}:{' '}
        <a href={contactPhoneHref(contact.phone)} dir="ltr" className="hover:underline">
          {contact.phone}
        </a>
      </p>
      {contactWhatsappHref(contact.whatsapp) ? (
        <p>
          {t('whatsapp')}:{' '}
          <a href={contactWhatsappHref(contact.whatsapp)} target="_blank" rel="noreferrer" dir="ltr" className="hover:underline">
            {contact.whatsapp}
          </a>
        </p>
      ) : null}
      <p>
        {t('email')}:{' '}
        <a href={`mailto:${contact.email}`} dir="ltr" className="hover:underline">
          {contact.email}
        </a>
      </p>
    </div>
  );
}
