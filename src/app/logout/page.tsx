import { getTranslations } from 'next-intl/server';
import { AutoLogout } from './auto-logout';

export const dynamic = 'force-dynamic';

/**
 * Someone typed /logout instead of using the account menu. The route used to be
 * a 404; now it finishes the job: the form below posts to the same endpoint the
 * menu uses and submits itself, so the session really ends and they land on the
 * sign-in page.
 */
export default async function LogoutPage() {
  const t = await getTranslations('common');
  return (
    <div className="mx-auto max-w-sm space-y-4 py-10 text-center">
      <h1 className="text-lg font-semibold">{t('signOut')}</h1>
      <AutoLogout label={t('signOut')} hint={t('signOutPageHint')} />
    </div>
  );
}
