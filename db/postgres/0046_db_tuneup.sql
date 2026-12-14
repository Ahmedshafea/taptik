-- Database tune-up from the code audit (14 Dec 2026). Same rules, same data:
--
-- 1. The shop-scope policies of the tables added after 0021 (add-ons, offers, meals,
--    order offers, push subscriptions) read app.merchant_id once per row. Wrapping it
--    in a sub-select makes Postgres read it once per query, as 0021 did for the older
--    tables (Supabase advisor "auth_rls_initplan"). Running it again on the older ones
--    changes nothing.
do $$
declare
  t text;
  cond text := $c$(coalesce((select current_setting('app.merchant_id', true)), '') = '' or merchant_id = (select current_setting('app.merchant_id', true)))$c$;
begin
  if not exists (select 1 from pg_roles where rolname = 'menuos_app') then
    return;
  end if;
  for t in
    select tablename from pg_policies
     where schemaname = 'public' and policyname = 'app_all' and qual like '%app.merchant_id%'
  loop
    execute format('alter policy app_all on public.%I using %s with check %s', t, cond, cond);
  end loop;
end $$;

-- 2. The two foreign keys without an index (advisor "unindexed foreign keys").
create index if not exists addon_item_prices_option_id_fk_idx on public.addon_item_prices (option_id);
create index if not exists order_offers_gift_item_id_fk_idx on public.order_offers (gift_item_id);

-- 3. A fixed search_path for the phone-key functions (advisor "function search path
--    mutable"), so a schema earlier on the path can never stand in for public.
alter function public.phone_key(text, text) set search_path = public, pg_temp;
alter function public.set_order_customer_key() set search_path = public, pg_temp;
alter function public.set_customer_phone_key() set search_path = public, pg_temp;

-- 4. Dates are ISO text (2026-12-14T15:00:43.931Z). One staff row got a Postgres-style
--    value from a manual fix; put any such value back in the app's form.
update public.staff
   set updated_at = to_char(updated_at::timestamptz at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 where updated_at !~ '^\d{4}-\d{2}-\d{2}T';
