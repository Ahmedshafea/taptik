import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { SESSION_COOKIE, requireUser } from '@/lib/auth';
import { listSessions } from '@/lib/repo';
import { formatDate } from '@/lib/format';
import { getLocale } from 'next-intl/server';
import { revokeOtherSessionsAction, revokeSessionAction } from './actions';
import { PasswordForm } from './password-form';

export const dynamic = 'force-dynamic';

function shortAgent(value: string | null, fallback: string): string {
  if (!value) return fallback;
  const browser = /firefox/i.test(value)
    ? 'Firefox'
    : /edg\//i.test(value)
      ? 'Edge'
      : /chrome/i.test(value)
        ? 'Chrome'
        : /safari/i.test(value)
          ? 'Safari'
          : 'Browser';
  const os = /windows/i.test(value)
    ? 'Windows'
    : /android/i.test(value)
      ? 'Android'
      : /iphone|ipad|ios/i.test(value)
        ? 'iOS'
        : /mac os/i.test(value)
          ? 'macOS'
          : /linux/i.test(value)
            ? 'Linux'
            : '';
  return os ? `${browser} · ${os}` : browser;
}

export default async function SessionsPage() {
  const user = await requireUser();
  const t = await getTranslations('sessions');
  const tCommon = await getTranslations('common');
  const locale = await getLocale();
  const current = (await cookies()).get(SESSION_COOKIE)?.value ?? '';
  const rows = await listSessions(user.id, current);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <form action={revokeOtherSessionsAction}>
          <button
            type="submit"
            className="rounded-lg border border-destructive/40 px-3 py-2 text-sm font-semibold text-destructive hover:bg-destructive/10"
          >
            {t('revokeOthers')}
          </button>
        </form>
      </div>

      <ul className="divide-y divide-border rounded-xl border bg-card">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <div className="space-y-0.5">
              <p className="font-medium">
                {shortAgent(row.user_agent, t('unknownDevice'))}
                {row.current ? <span className="ms-2 text-xs text-primary">({t('current')})</span> : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('started', { date: formatDate(row.created_at, locale) })}
                {row.ip ? ` · ${row.ip}` : ''}
              </p>
            </div>
            <form action={revokeSessionAction}>
              <input type="hidden" name="id" value={row.id} />
              <button
                type="submit"
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                {row.current ? tCommon('signOut') : t('revoke')}
              </button>
            </form>
          </li>
        ))}
      </ul>

      <PasswordForm />
    </div>
  );
}
