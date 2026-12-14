import { all, newId, one, run, write } from '../db';
import { RepoError, ts } from './core';

/* ------------------------------------------------------------------ tickets */

export type TicketStatus = 'open' | 'answered' | 'closed';

export interface SupportTicket {
  id: string;
  merchant_id: string;
  merchant_name?: string;
  subject: string;
  status: TicketStatus;
  escalated: boolean;
  opened_by_name: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  messages_count?: number;
}

export interface SupportMessage {
  id: string;
  author_kind: 'shop' | 'platform';
  author_name: string | null;
  body: string;
  created_at: string;
}

const SUBJECT_MAX = 140;
const BODY_MAX = 4000;

function mapTicket(row: Record<string, unknown>): SupportTicket {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    merchant_name: row.merchant_name === undefined ? undefined : String(row.merchant_name ?? ''),
    subject: String(row.subject),
    status: String(row.status) as TicketStatus,
    escalated: Number(row.escalated ?? 0) === 1,
    opened_by_name: (row.opened_by_name as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    closed_at: (row.closed_at as string | null) ?? null,
    messages_count: row.messages_count === undefined ? undefined : Number(row.messages_count),
  };
}

/** A shop opens a ticket with its first message. */
export async function createTicket(input: {
  merchantId: string;
  userId: string;
  name: string | null;
  subject: string;
  body: string;
}): Promise<string> {
  const subject = input.subject.trim().slice(0, SUBJECT_MAX);
  const body = input.body.trim().slice(0, BODY_MAX);
  if (!subject || !body) throw new RepoError('ticket_empty');
  const id = newId();
  const time = ts();
  await write([
    {
      sql: `insert into support_tickets (id, merchant_id, subject, status, opened_by_user, opened_by_name, created_at, updated_at)
            values (?, ?, ?, 'open', ?, ?, ?, ?)`,
      params: [id, input.merchantId, subject, input.userId, input.name, time, time],
    },
    {
      sql: `insert into support_messages (id, ticket_id, merchant_id, author_kind, author_user, author_name, body, created_at)
            values (?, ?, ?, 'shop', ?, ?, ?, ?)`,
      params: [newId(), id, input.merchantId, input.userId, input.name, body, time],
    },
  ]);
  return id;
}

/**
 * A reply moves the ticket to whoever has to answer next: a shop reply reopens
 * it for the platform, a platform reply marks it answered.
 */
export async function replyTicket(input: {
  ticketId: string;
  merchantId: string;
  kind: 'shop' | 'platform';
  userId: string;
  name: string | null;
  body: string;
}): Promise<void> {
  const body = input.body.trim().slice(0, BODY_MAX);
  if (!body) throw new RepoError('ticket_empty');
  const ticket = await one<{ status: string }>('select status from support_tickets where id = ? and merchant_id = ?', [input.ticketId, input.merchantId]);
  if (!ticket) throw new RepoError('ticket_not_found');
  const time = ts();
  await write([
    {
      sql: `insert into support_messages (id, ticket_id, merchant_id, author_kind, author_user, author_name, body, created_at)
            values (?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [newId(), input.ticketId, input.merchantId, input.kind, input.userId, input.name, body, time],
    },
    {
      sql: `update support_tickets set status = ?, closed_at = null, updated_at = ? where id = ? and merchant_id = ?`,
      params: [input.kind === 'shop' ? 'open' : 'answered', time, input.ticketId, input.merchantId],
    },
  ]);
}

export async function closeTicket(merchantId: string, ticketId: string): Promise<void> {
  const time = ts();
  await run(`update support_tickets set status = 'closed', closed_at = ?, updated_at = ? where id = ? and merchant_id = ?`, [
    time,
    time,
    ticketId,
    merchantId,
  ]);
}

export async function setTicketEscalated(ticketId: string, escalated: boolean): Promise<void> {
  await run('update support_tickets set escalated = ?, updated_at = ? where id = ?', [escalated ? 1 : 0, ts(), ticketId]);
}

export async function listShopTickets(merchantId: string, limit = 50): Promise<SupportTicket[]> {
  const rows = await all<Record<string, unknown>>(
    `select t.*, (select count(*) from support_messages m where m.ticket_id = t.id) as messages_count
       from support_tickets t where t.merchant_id = ? order by t.updated_at desc limit ?`,
    [merchantId, limit]
  );
  return rows.map(mapTicket);
}

export async function getTicket(ticketId: string, merchantId?: string): Promise<{ ticket: SupportTicket; messages: SupportMessage[] } | null> {
  const row = await one<Record<string, unknown>>(
    `select t.*, m.name as merchant_name from support_tickets t join merchants m on m.id = t.merchant_id
      where t.id = ?${merchantId ? ' and t.merchant_id = ?' : ''}`,
    merchantId ? [ticketId, merchantId] : [ticketId]
  );
  if (!row) return null;
  const messages = await all<SupportMessage>(
    'select id, author_kind, author_name, body, created_at from support_messages where ticket_id = ? order by created_at asc',
    [ticketId]
  );
  return { ticket: mapTicket(row), messages };
}

/** The platform's ticket list: open first, then escalated, newest activity first. */
export async function listTicketsAdmin(filter: 'waiting' | 'escalated' | 'all' = 'waiting', limit = 200): Promise<SupportTicket[]> {
  const where = filter === 'waiting' ? "t.status = 'open'" : filter === 'escalated' ? "t.escalated = 1 and t.status <> 'closed'" : '1 = 1';
  const rows = await all<Record<string, unknown>>(
    `select t.*, m.name as merchant_name, (select count(*) from support_messages x where x.ticket_id = t.id) as messages_count
       from support_tickets t join merchants m on m.id = t.merchant_id
      where ${where}
      order by t.updated_at desc limit ?`,
    [limit]
  );
  return rows.map(mapTicket);
}

/* -------------------------------------------------------------------- notes */

export interface ShopNote {
  id: string;
  merchant_id: string;
  merchant_name?: string;
  author_email: string | null;
  body: string;
  escalated: boolean;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
}

function mapNote(row: Record<string, unknown>): ShopNote {
  return {
    id: String(row.id),
    merchant_id: String(row.merchant_id),
    merchant_name: row.merchant_name === undefined ? undefined : String(row.merchant_name ?? ''),
    author_email: (row.author_email as string | null) ?? null,
    body: String(row.body),
    escalated: Number(row.escalated ?? 0) === 1,
    resolved_at: (row.resolved_at as string | null) ?? null,
    resolved_by: (row.resolved_by as string | null) ?? null,
    created_at: String(row.created_at),
  };
}

export async function addShopNote(input: { merchantId: string; userId: string; email: string; body: string; escalated: boolean }): Promise<string> {
  const body = input.body.trim().slice(0, BODY_MAX);
  if (!body) throw new RepoError('note_empty');
  const id = newId();
  await run(
    `insert into shop_notes (id, merchant_id, author_user, author_email, body, escalated, created_at) values (?, ?, ?, ?, ?, ?, ?)`,
    [id, input.merchantId, input.userId, input.email, body, input.escalated ? 1 : 0, ts()]
  );
  return id;
}

export async function listShopNotes(merchantId: string, limit = 100): Promise<ShopNote[]> {
  const rows = await all<Record<string, unknown>>('select * from shop_notes where merchant_id = ? order by created_at desc limit ?', [merchantId, limit]);
  return rows.map(mapNote);
}

export async function resolveShopNote(merchantId: string, noteId: string, by: string): Promise<void> {
  await run('update shop_notes set resolved_at = ?, resolved_by = ? where id = ? and merchant_id = ? and resolved_at is null', [
    ts(),
    by,
    noteId,
    merchantId,
  ]);
}

/** Escalated notes nobody resolved yet, for the full admins' queue. */
export async function listOpenEscalations(limit = 100): Promise<ShopNote[]> {
  const rows = await all<Record<string, unknown>>(
    `select n.*, m.name as merchant_name from shop_notes n join merchants m on m.id = n.merchant_id
      where n.escalated = 1 and n.resolved_at is null order by n.created_at desc limit ?`,
    [limit]
  );
  return rows.map(mapNote);
}

/** Counts for the console home and the menu badge. */
export async function supportCounts(): Promise<{ waiting: number; escalated: number }> {
  const row = await one<{ waiting: number; escalated: number }>(
    `select (select count(*) from support_tickets where status = 'open')::int as waiting,
            ((select count(*) from support_tickets where escalated = 1 and status <> 'closed')
             + (select count(*) from shop_notes where escalated = 1 and resolved_at is null))::int as escalated`
  );
  return { waiting: Number(row?.waiting ?? 0), escalated: Number(row?.escalated ?? 0) };
}
