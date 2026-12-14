import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { listOpenEscalations, listTicketsAdmin, supportCounts } from '@/lib/repo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

const FILTERS = ['waiting', 'escalated', 'all'] as const;

/** The platform's support desk: tickets waiting for an answer, and what was handed to the full admins. */
export default async function SupportDeskPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requirePlatformAdmin();
  const t = await getTranslations('admin.sup');
  const locale = await getLocale();
  const sp = await searchParams;
  const filter = (FILTERS as readonly string[]).includes(sp.f ?? '') ? (sp.f as (typeof FILTERS)[number]) : 'waiting';
  const [tickets, escalations, counts] = await Promise.all([listTicketsAdmin(filter), listOpenEscalations(), supportCounts()]);

  return (
    <div className="space-y-5" data-testid="support-desk">
      <div>
        <h1 className="page-title">{t('deskTitle')}</h1>
        <p className="page-subtitle">{t('deskSubtitle')}</p>
      </div>

      <nav className="flex gap-1.5" data-testid="desk-filters">
        {FILTERS.map((key) => (
          <Link
            key={key}
            href={`/admin-console/support?f=${key}`}
            className={`rounded-full border px-3.5 py-1.5 text-sm ${filter === key ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'bg-card hover:bg-muted'}`}
          >
            {t(`filter.${key}`)}
            {key === 'waiting' && counts.waiting > 0 ? <span className="num ms-1">({counts.waiting})</span> : null}
          </Link>
        ))}
      </nav>

      <Card>
        <CardContent className="pt-5">
          {tickets.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('noTickets')}</p>
          ) : (
            <ul className="divide-y" data-testid="desk-tickets">
              {tickets.map((ticket) => (
                <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5" data-ticket={ticket.id}>
                  <span>
                    <Link href={`/admin-console/support/${ticket.id}`} className="font-medium hover:underline">{ticket.subject}</Link>
                    <span className="block text-xs text-muted-foreground">
                      {ticket.merchant_name} · {t(`ticketStatus.${ticket.status}`)}
                      {ticket.escalated && ticket.status !== 'closed' ? ` · ${t('escalatedTag')}` : ''}
                    </span>
                  </span>
                  <span className="num text-xs text-muted-foreground" dir="ltr">{formatDateTime(ticket.updated_at, locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('escalationsTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {escalations.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('noEscalations')}</p>
          ) : (
            <ul className="space-y-2 text-sm" data-testid="desk-escalations">
              {escalations.map((note) => (
                <li key={note.id} className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2">
                  <Link href={`/admin-console/merchants/${note.merchant_id}?tab=notes`} className="font-medium hover:underline">{note.merchant_name}</Link>
                  <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap">{note.body}</p>
                  <p className="num mt-1 text-[11px] text-muted-foreground" dir="ltr">{formatDateTime(note.created_at, locale)} · {note.author_email ?? '—'}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
