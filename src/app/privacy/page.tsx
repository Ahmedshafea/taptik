import { getLocale, getTranslations } from 'next-intl/server';
import { LegalPage } from '@/components/legal-page';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  await getLocale();
  const t = await getTranslations('landing.footer');
  return { title: t('privacy') };
}

export default function Page() {
  return <LegalPage kind="privacy" />;
}
