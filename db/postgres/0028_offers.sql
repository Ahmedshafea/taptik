-- Offers and discounts: a percentage or a fixed amount off, on the whole menu,
-- on chosen sections or on chosen items, between two dates and, if set, only
-- between two times of the day. Order lines keep what the discount was, so a
-- receipt shows it even after the offer is changed or deleted.
create table if not exists offers (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  name_ar     text not null,
  name_en     text,
  kind        text not null check (kind in ('percent', 'amount')),
  value       numeric(12,2) not null check (value > 0),
  scope       text not null default 'all' check (scope in ('all', 'sections', 'items')),
  starts_on   text,          -- YYYY-MM-DD in the shop's time zone, inclusive
  ends_on     text,          -- YYYY-MM-DD, inclusive
  daily_from  text,          -- HH:MM, with daily_to: only these hours each day
  daily_to    text,
  is_active   integer not null default 1,
  sort_order  integer not null default 0,
  created_at  text not null,
  updated_at  text not null
);

create table if not exists offer_targets (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  offer_id    text not null references offers(id) on delete cascade,
  item_id     text references menu_items(id) on delete cascade,
  section_id  text references menu_sections(id) on delete cascade,
  check ((item_id is null) <> (section_id is null))
);

create index if not exists offers_merchant_idx on offers(merchant_id);
create index if not exists offer_targets_offer_idx on offer_targets(offer_id);
create index if not exists offer_targets_merchant_idx on offer_targets(merchant_id);
create index if not exists offer_targets_item_idx on offer_targets(item_id);
create index if not exists offer_targets_section_idx on offer_targets(section_id);

-- per unit, before the discount (item and its add-ons), the discount, and the offer's name
alter table order_items add column if not exists original_price numeric(12,2);
alter table order_items add column if not exists discount numeric(12,2) not null default 0;
alter table order_items add column if not exists offer_name text;

do $$
declare
  t text;
  cond text := $c$(coalesce(current_setting('app.merchant_id', true), '') = '' or merchant_id = current_setting('app.merchant_id', true))$c$;
begin
  foreach t in array array['offers', 'offer_targets'] loop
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
