import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { currentUser } from '@/lib/auth';
import { getInviteByToken } from '@/lib/repo';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import AcceptInviteForm from './accept-invite-form';
import { GoogleButton } from '@/components/google-button';

export const dynamic = 'force-dynamic';

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const tAuth = await getTranslations('auth');
  const tErrors = await getTranslations('errors');
  const t = await getTranslations('invite');
  const tRoles = await getTranslations('roles');

  const invite = await getInviteByToken(token);
  const user = await currentUser();

  if (!invite) {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6 text-center">
          <p className="text-sm text-muted-foreground">{t('notFound')}</p>
          <Button asChild variant="outline">
            <Link href="/login">{t('goLogin')}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (invite.status !== 'invited') {
    return (
      <Card>
        <CardContent className="space-y-4 pt-6 text-center">
          <p className="text-sm text-muted-foreground">{t('used')}</p>
          <Button asChild variant="outline">
            <Link href="/login">{t('used')}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const roleLabel = invite.is_platform_admin
    ? t(invite.admin_role === 'support' ? 'platformSupport' : 'platformAdmin')
    : invite.role === 'owner' ? tRoles('owner') : invite.role === 'manager' ? tRoles('manager') : tRoles('cashier');

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <h1 className="text-xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('joinedTo', { merchant: invite.merchant_name })}</p>
        <p className="text-xs text-muted-foreground">{t('role', { role: roleLabel })}</p>
      </div>

      {error ? (
        <p className="error-text text-center" data-testid="invite-error">
          {error === 'google_mismatch' ? tAuth('googleError.mismatch', { email: invite.email }) : tErrors(error as never)}
        </p>
      ) : null}

      {user ? null : <GoogleButton invite={token} />}

      <AcceptInviteForm
        token={token}
        email={invite.email}
        isAuthenticated={Boolean(user)}
        currentEmail={user?.email ?? null}
      />
    </div>
  );
}
