-- Offers on the whole order: free delivery, a discount once the order reaches an
-- amount, or a gift item. At most one applies to an order: the one worth most to
-- the guest. The order keeps what was applied, so receipts read right later.
create table if not exists order_offers (
  id            text primary key,
  merchant_id   text not null references merchants(id) on delete cascade,
  name_ar       text not null,
  name_en       text,
  type          text not null check (type in ('free_delivery', 'order_discount', 'gift')),
  min_subtotal  numeric(12,2) not null default 0,
  kind          text check (kind in ('percent', 'amount')),
  value         numeric(12,2),
  max_discount  numeric(12,2),
  gift_item_id  text references menu_items(id) on delete set null,
  modes         text not null default 'dine_in,pickup,delivery',
  starts_on     text,
  ends_on       text,
  daily_from    text,
  daily_to      text,
  is_active     integer not null default 1,
  created_at    text not null,
  updated_at    text not null
);
create index if not exists order_offers_merchant_idx on order_offers(merchant_id);

alter table orders add column if not exists order_discount numeric(12,2) not null default 0;
alter table orders add column if not exists order_offer_name text;
alter table orders add column if not exists delivery_waived numeric(12,2) not null default 0;
alter table order_items add column if not exists is_gift integer not null default 0;

do $$
declare
  cond text := $c$(coalesce(current_setting('app.merchant_id', true), '') = '' or merchant_id = current_setting('app.merchant_id', true))$c$;
begin
  alter table public.order_offers enable row level security;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.order_offers from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.order_offers from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on public.order_offers to menuos_app;
    drop policy if exists app_all on public.order_offers;
    execute format('create policy app_all on public.order_offers for all to menuos_app using %s with check %s', cond, cond);
  end if;
end $$;
