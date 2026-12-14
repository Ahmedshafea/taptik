-- Support without entering the shop (15 Dec 2026).
--
-- support_tickets / support_messages: a shop opens a ticket from its dashboard, the
-- platform's support answers, closes it or hands it to a full admin (escalated).
-- status: open (waiting for the platform) | answered (waiting for the shop) | closed.
--
-- shop_notes: the platform's own dated notes on a shop, never shown to the shop.
-- A note can be escalated to the full admins; one of them marks it resolved.
-- The single merchants.admin_note becomes the first note of each shop that had one
-- (the column stays, nothing reads it any more).
create table if not exists support_tickets (
  id              text primary key,
  merchant_id     text not null references merchants(id) on delete cascade,
  subject         text not null,
  status          text not null default 'open',
  escalated       integer not null default 0,
  opened_by_user  text references users(id) on delete set null,
  opened_by_name  text,
  created_at      text not null,
  updated_at      text not null,
  closed_at       text
);
create index if not exists support_tickets_merchant_idx on support_tickets(merchant_id, updated_at desc);
create index if not exists support_tickets_open_idx on support_tickets(status, updated_at desc) where status <> 'closed';
create index if not exists support_tickets_opened_by_fk_idx on support_tickets(opened_by_user);

create table if not exists support_messages (
  id           text primary key,
  ticket_id    text not null references support_tickets(id) on delete cascade,
  merchant_id  text not null references merchants(id) on delete cascade,
  author_kind  text not null,            -- 'shop' | 'platform'
  author_user  text references users(id) on delete set null,
  author_name  text,
  body         text not null,
  created_at   text not null
);
create index if not exists support_messages_ticket_idx on support_messages(ticket_id, created_at);
create index if not exists support_messages_merchant_fk_idx on support_messages(merchant_id);
create index if not exists support_messages_author_fk_idx on support_messages(author_user);

create table if not exists shop_notes (
  id            text primary key,
  merchant_id   text not null references merchants(id) on delete cascade,
  author_user   text references users(id) on delete set null,
  author_email  text,
  body          text not null,
  escalated     integer not null default 0,
  resolved_at   text,
  resolved_by   text,
  created_at    text not null
);
create index if not exists shop_notes_merchant_idx on shop_notes(merchant_id, created_at desc);
create index if not exists shop_notes_escalated_idx on shop_notes(created_at desc) where escalated = 1 and resolved_at is null;
create index if not exists shop_notes_author_fk_idx on shop_notes(author_user);

insert into shop_notes (id, merchant_id, author_email, body, created_at)
select 'note_' || m.id, m.id, null, m.admin_note, coalesce(m.updated_at, m.created_at)
  from merchants m
 where coalesce(trim(m.admin_note), '') <> ''
on conflict (id) do nothing;

do $$
declare
  t text;
  cond text := $c$(coalesce((select current_setting('app.merchant_id', true)), '') = '' or merchant_id = (select current_setting('app.merchant_id', true)))$c$;
begin
  foreach t in array array['support_tickets', 'support_messages', 'shop_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on public.%I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on public.%I from authenticated', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'menuos_app') then
      execute format('grant select, insert, update, delete on public.%I to menuos_app', t);
      execute format('drop policy if exists app_all on public.%I', t);
      execute format('create policy app_all on public.%I for all to menuos_app using %s with check %s', t, cond, cond);
    end if;
  end loop;
end $$;
