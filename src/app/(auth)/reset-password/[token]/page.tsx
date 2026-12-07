import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import ResetForm from './reset-form';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations('auth');
  const looksValid = /^[a-f0-9]{64}$/.test(token);

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('resetTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('resetSubtitle')}</p>
      </div>

      {looksValid ? (
        <ResetForm token={token} />
      ) : (
        <p className="error-text text-center">{t('resetInvalid')}</p>
      )}

      <p className="text-center text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('backToLogin')}
        </Link>
      </p>
    </div>
  );
}
