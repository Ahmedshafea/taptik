import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatDateTime } from '@/lib/format';
import { listShopNotes, listShopTickets } from '@/lib/repo';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { addShopNoteAction, resolveShopNoteAction } from '../support-actions';

/** The platform's dated notes on a shop, its escalations, and the tickets the shop opened. */
export async function NotesTab({ id, full }: { id: string; full: boolean }) {
  const t = await getTranslations('admin.sup');
  const locale = await getLocale();
  const [notes, tickets] = await Promise.all([listShopNotes(id), listShopTickets(id, 30)]);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('notesTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <form action={addShopNoteAction} className="space-y-2" data-testid="note-form">
            <input type="hidden" name="merchant_id" value={id} />
            <textarea name="body" required rows={3} maxLength={4000} placeholder={t('notePlaceholder')} className="w-full rounded-md border bg-background px-2.5 py-2 text-sm" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" name="escalate" className="h-4 w-4" />
                {t('escalateBox')}
              </label>
              <button type="submit" className="h-9 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground">{t('addNote')}</button>
            </div>
          </form>
          {notes.length === 0 ? (
            <p className="text-muted-foreground">{t('noNotes')}</p>
          ) : (
            <ul className="space-y-2" data-testid="note-list">
              {notes.map((note) => (
                <li
                  key={note.id}
                  data-escalated={note.escalated && !note.resolved_at ? '1' : '0'}
                  className={`rounded-md border px-3 py-2 ${note.escalated && !note.resolved_at ? 'border-amber-300 bg-amber-50' : ''}`}
                >
                  <p className="whitespace-pre-wrap">{note.body}</p>
                  <p className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span dir="ltr" className="num">{formatDateTime(note.created_at, locale)} · {note.author_email ?? '—'}</span>
                    {note.escalated ? (
                      note.resolved_at ? (
                        <span>{t('resolvedBy', { by: note.resolved_by ?? '—' })}</span>
                      ) : full ? (
                        <form action={resolveShopNoteAction}>
                          <input type="hidden" name="merchant_id" value={id} />
                          <input type="hidden" name="note_id" value={note.id} />
                          <button type="submit" className="rounded-md border bg-background px-2 py-0.5 text-xs text-foreground hover:bg-muted">{t('resolve')}</button>
                        </form>
                      ) : (
                        <span className="font-semibold text-amber-800">{t('waitingAdmins')}</span>
                      )
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('shopTicketsTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {tickets.length === 0 ? (
            <p className="text-muted-foreground">{t('noTickets')}</p>
          ) : (
            <ul className="divide-y rounded-md border" data-testid="shop-tickets">
              {tickets.map((ticket) => (
                <li key={ticket.id} className="px-3 py-2">
                  <Link href={`/admin-console/support/${ticket.id}`} className="font-medium hover:underline">{ticket.subject}</Link>
                  <p className="text-xs text-muted-foreground">
                    {t(`ticketStatus.${ticket.status}`)}
                    {ticket.escalated && ticket.status !== 'closed' ? ` · ${t('escalatedTag')}` : ''} ·{' '}
                    <span className="num" dir="ltr">{formatDateTime(ticket.updated_at, locale)}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
