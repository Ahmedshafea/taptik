import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { listAudit } from '@/lib/admin-audit';
import { formatDateTime } from '@/lib/format';
import { Card, CardContent } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

/** Everything done from the admin console, newest first. */
export default async function AdminAuditPage() {
  await requirePlatformAdmin();
  const t = await getTranslations('admin');
  const locale = await getLocale();
  const rows = await listAudit({ limit: 300 });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('auditTitle')}</h1>
        <p className="page-subtitle">{t('auditSubtitle')}</p>
      </div>
      <Card>
        <CardContent className="pt-4">
          {rows.length === 0 ? <p className="text-sm text-muted-foreground">{t('auditEmpty')}</p> : (
            <ul className="divide-y text-sm" data-testid="audit-all">
              {rows.map((entry) => (
                <li key={entry.id} className="py-2.5" data-action={entry.action}>
                  <p className="flex flex-wrap items-baseline justify-between gap-2">
                    <span>
                      <span className="font-medium">{t.has(`auditAction.${entry.action}` as never) ? t(`auditAction.${entry.action}` as never) : entry.action}</span>
                      {entry.merchant_name ? (
                        <>
                          {' · '}
                          {entry.action === 'delete' ? (
                            <span>{entry.merchant_name}</span>
                          ) : (
                            <Link href={`/admin-console/merchants/${entry.merchant_id}`} className="text-primary hover:underline">{entry.merchant_name}</Link>
                          )}
                        </>
                      ) : null}
                    </span>
                    <span className="num text-xs text-muted-foreground" dir="ltr">{formatDateTime(entry.created_at, locale)} · {entry.admin_email ?? '—'}</span>
                  </p>
                  {entry.reason ? <p className="text-xs">{t('reason')}: {entry.reason}</p> : null}
                  {entry.detail ? <p dir="ltr" className="text-start text-[11px] text-muted-foreground">{entry.detail}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
