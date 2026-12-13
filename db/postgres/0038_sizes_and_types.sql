-- Sizes and types: a library group whose choices are the item's own price
-- (small 15, large 25), not an add-on on top of it.
--   addon_groups.kind       'addons' (as before: a price on top) or 'variants'
--   addon_item_prices       a variant group's price per item and choice; a choice
--                           with no price for an item is not offered on it
alter table addon_groups add column if not exists kind text not null default 'addons';
do $$ begin
  alter table addon_groups add constraint addon_groups_kind_check check (kind in ('addons', 'variants'));
exception when duplicate_object then null; end $$;

create table if not exists addon_item_prices (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  item_id     text not null references menu_items(id) on delete cascade,
  option_id   text not null references addon_options(id) on delete cascade,
  price       numeric(12,2) not null check (price >= 0),
  unique (item_id, option_id)
);
create index if not exists addon_item_prices_merchant_idx on addon_item_prices(merchant_id);

do $$
declare
  cond text := $c$(coalesce(current_setting('app.merchant_id', true), '') = '' or merchant_id = current_setting('app.merchant_id', true))$c$;
begin
  alter table public.addon_item_prices enable row level security;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.addon_item_prices from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.addon_item_prices from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on public.addon_item_prices to menuos_app;
    drop policy if exists app_all on public.addon_item_prices;
    execute format('create policy app_all on public.addon_item_prices for all to menuos_app using %s with check %s', cond, cond);
  end if;
end $$;
