-- Indexes for the 25 foreign keys that had none (Supabase performance advisor,
-- "unindexed foreign keys"). Deletes and joins on these columns scan the whole
-- table without them; with little data that is invisible, it grows with the data.
create index if not exists alerts_related_card_id_fk_idx on public.alerts (related_card_id);
create index if not exists alerts_related_customer_id_fk_idx on public.alerts (related_customer_id);
create index if not exists branch_tables_merchant_id_fk_idx on public.branch_tables (merchant_id);
create index if not exists cards_program_id_fk_idx on public.cards (program_id);
create index if not exists cashier_attempts_branch_id_fk_idx on public.cashier_attempts (branch_id);
create index if not exists cashier_attempts_card_id_fk_idx on public.cashier_attempts (card_id);
create index if not exists login_challenges_user_id_fk_idx on public.login_challenges (user_id);
create index if not exists menu_item_option_groups_merchant_id_fk_idx on public.menu_item_option_groups (merchant_id);
create index if not exists menu_item_options_group_id_fk_idx on public.menu_item_options (group_id);
create index if not exists menu_item_options_merchant_id_fk_idx on public.menu_item_options (merchant_id);
create index if not exists order_item_options_merchant_id_fk_idx on public.order_item_options (merchant_id);
create index if not exists order_item_options_order_item_id_fk_idx on public.order_item_options (order_item_id);
create index if not exists payments_plan_id_fk_idx on public.payments (plan_id);
create index if not exists platform_settings_updated_by_fk_idx on public.platform_settings (updated_by);
create index if not exists program_rewards_merchant_id_fk_idx on public.program_rewards (merchant_id);
create index if not exists staff_branch_id_fk_idx on public.staff (branch_id);
create index if not exists subscriptions_plan_id_fk_idx on public.subscriptions (plan_id);
create index if not exists transactions_approved_by_staff_id_fk_idx on public.transactions (approved_by_staff_id);
create index if not exists transactions_branch_id_fk_idx on public.transactions (branch_id);
create index if not exists transactions_staff_id_fk_idx on public.transactions (staff_id);
create index if not exists waiter_calls_branch_id_fk_idx on public.waiter_calls (branch_id);
create index if not exists wallet_message_deliveries_merchant_id_fk_idx on public.wallet_message_deliveries (merchant_id);
create index if not exists wallet_message_deliveries_message_id_fk_idx on public.wallet_message_deliveries (message_id);
create index if not exists wallet_passes_card_id_fk_idx on public.wallet_passes (card_id);
create index if not exists wallet_sync_queue_card_id_fk_idx on public.wallet_sync_queue (card_id);

-- The shop-scope policies (0020) read app.merchant_id once per query instead of
-- once per row: the setting is wrapped in a sub-select, which Postgres evaluates
-- a single time (Supabase advisor "auth_rls_initplan"). Same rule, same result.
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
