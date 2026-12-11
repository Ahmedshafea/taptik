-- Meals (combos): a menu item of kind 'meal' with one price, made of fixed items
-- (sandwich + fries) and choices (pick a drink). The choices are the item's own
-- option groups, so the guest menu and order pricing need nothing new for them;
-- an option can point at the menu item it stands for (to show what a meal saves).
alter table menu_items add column if not exists kind text not null default 'item';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'menu_items_kind_check') then
    alter table menu_items add constraint menu_items_kind_check check (kind in ('item', 'meal'));
  end if;
end $$;
alter table menu_item_options add column if not exists item_id text references menu_items(id) on delete set null;
create index if not exists menu_item_options_item_idx on menu_item_options(item_id);

create table if not exists meal_components (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  meal_id     text not null references menu_items(id) on delete cascade,
  item_id     text references menu_items(id) on delete set null,
  name_ar     text not null,   -- kept, so the meal still reads right if the item is renamed or deleted
  name_en     text,
  qty         integer not null default 1 check (qty between 1 and 20),
  sort_order  integer not null default 0
);
create index if not exists meal_components_meal_idx on meal_components(meal_id);
create index if not exists meal_components_item_idx on meal_components(item_id);
create index if not exists meal_components_merchant_idx on meal_components(merchant_id);

-- what was in the meal, written on the order line for the kitchen and the receipt
alter table order_items add column if not exists components text;

do $$
declare
  cond text := $c$(coalesce(current_setting('app.merchant_id', true), '') = '' or merchant_id = current_setting('app.merchant_id', true))$c$;
begin
  alter table public.meal_components enable row level security;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.meal_components from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.meal_components from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on public.meal_components to menuos_app;
    drop policy if exists app_all on public.meal_components;
    execute format('create policy app_all on public.meal_components for all to menuos_app using %s with check %s', cond, cond);
  end if;
end $$;
