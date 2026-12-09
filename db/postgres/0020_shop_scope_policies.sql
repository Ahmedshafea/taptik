-- Row level security that knows which shop a request is for.
--
-- The app sets app.merchant_id at the start of every transaction it runs for a
-- signed-in shop (src/lib/db.ts, enterShopScope). With it set, these tables show
-- and accept only that shop's rows, so a query that forgot `merchant_id = ?` still
-- cannot read or change another shop. Without it (guests ordering from a menu,
-- the daily jobs, the platform console) nothing changes.
--
-- The policy keeps its name (app_all) and role (menuos_app); only its condition
-- changes. Tables not listed here (merchants, staff, subscriptions, payments,
-- admin_audit, ...) keep the open policy.
do $$
declare
  t text;
  cond text := $c$(coalesce(current_setting('app.merchant_id', true), '') = '' or merchant_id = current_setting('app.merchant_id', true))$c$;
begin
  if not exists (select 1 from pg_roles where rolname = 'menuos_app') then
    return;
  end if;
  foreach t in array array[
    'branches', 'branch_tables',
    'menu_sections', 'menu_items', 'menu_item_option_groups', 'menu_item_options',
    'orders', 'order_items', 'order_item_options', 'order_ratings',
    'customers', 'cards', 'transactions', 'programs', 'program_rewards', 'cashier_attempts',
    'bookings', 'waiter_calls', 'alerts', 'digests',
    'wallet_passes', 'wallet_sync_queue', 'wallet_messages', 'wallet_message_deliveries'
  ] loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'app_all') then
      execute format('alter policy app_all on public.%I to menuos_app using %s with check %s', t, cond, cond);
    else
      execute format('create policy app_all on public.%I for all to menuos_app using %s with check %s', t, cond, cond);
    end if;
  end loop;
end $$;
