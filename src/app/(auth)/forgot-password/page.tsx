import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import ForgotForm from './forgot-form';

export const dynamic = 'force-dynamic';

export default async function ForgotPasswordPage() {
  const t = await getTranslations('auth');

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('forgotTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('forgotSubtitle')}</p>
      </div>

      <ForgotForm />

      <p className="text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('backToLogin')}
        </Link>
      </p>
    </div>
  );
}
