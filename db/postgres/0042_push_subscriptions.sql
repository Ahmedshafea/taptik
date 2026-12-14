-- Web push on the customer's loyalty card (the card installed on the phone, or open in the
-- browser): one row per phone that allowed notifications for a card.
create table if not exists push_subscriptions (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  card_id     text not null references cards(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  failures    integer not null default 0,
  last_error  text,
  created_at  text not null,
  last_sent_at text
);
create index if not exists push_subscriptions_card_idx on push_subscriptions(card_id);
create index if not exists push_subscriptions_merchant_idx on push_subscriptions(merchant_id);

do $$
declare
  cond text := $c$(coalesce(current_setting('app.merchant_id', true), '') = '' or merchant_id = current_setting('app.merchant_id', true))$c$;
begin
  alter table public.push_subscriptions enable row level security;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.push_subscriptions from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.push_subscriptions from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on public.push_subscriptions to menuos_app;
    drop policy if exists app_all on public.push_subscriptions;
    execute format('create policy app_all on public.push_subscriptions for all to menuos_app using %s with check %s', cond, cond);
  end if;
end $$;
