-- Postgres schema (Supabase). Generated from the final SQLite schema of migrations 0001-0020
-- (kept in db/sqlite-migrations-archive). Timestamps are ISO text, flags are 0/1 integers.
create or replace function public.iso_now() returns text language sql stable set search_path = '' as $$ select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;

create table if not exists users (
id text primary key,
email text not null unique,
password_hash text not null,
full_name text,
created_at text not null default public.iso_now()
);
create table if not exists sessions (
id text primary key,
user_id text not null references users(id) on delete cascade,
expires_at text not null,
created_at text not null default public.iso_now()
, user_agent text, ip text, last_seen_at text);
create table if not exists merchants (
id text primary key,
name text not null,
slug text unique,
country text not null default 'SA',
currency text not null default 'SAR',
phone text,
email text,
logo_url text,
timezone text not null default 'Asia/Riyadh',
default_locale text not null default 'ar',
onboarding_completed integer not null default 0,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
, menu_theme text not null default 'dark', brand_color text, theme text not null default 'olive', app_settings text not null default '{}');
create table if not exists branches (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
name text not null,
code text,
address text,
city text,
country text,
phone text,
is_active integer not null default 1,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
, menu_slug text);
create table if not exists staff (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
user_id text unique references users(id) on delete set null,
email text not null,
full_name text,
phone text,
role text not null default 'cashier' check (role in ('owner','manager','cashier')),
branch_id text references branches(id) on delete set null,
status text not null default 'invited' check (status in ('invited','active','disabled')),
is_platform_admin integer not null default 0,
invite_token text not null unique,
invited_at text not null default public.iso_now(),
accepted_at text,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now(),
unique (merchant_id, email)
);
create table if not exists programs (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
name text not null,
description text,
type text not null default 'points' check (type in ('points','stamps','cashback')),
points_per_currency double precision not null default 1,
stamps_required integer,
reward_title text,
reward_description text,
reward_cost_points integer not null default 100,
is_active integer not null default 1,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
, slug text, logo_url text, background_color text not null default '#0f172a', text_color text not null default '#ffffff', terms text, min_minutes_between_stamps integer not null default 30, max_invoice_amount double precision, invoice_required integer not null default 0, welcome_points integer not null default 0, join_enabled integer not null default 1, currency_per_point double precision not null default 1, wallet_class_id text, wallet_class_status text, wallet_class_error text, wallet_class_synced_at text);
create table if not exists customers (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
full_name text not null,
phone text not null,
email text,
birthday text,
notes text,
total_visits integer not null default 0,
total_spent double precision not null default 0,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now(), marketing_opt_in integer not null default 0, auth_provider text not null default 'local', external_id text,
unique (merchant_id, phone)
);
create table if not exists cards (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
customer_id text not null references customers(id) on delete cascade,
program_id text not null references programs(id),
card_number text not null unique,
points integer not null default 0,
stamps integer not null default 0,
balance double precision not null default 0,
status text not null default 'active' check (status in ('active','suspended','expired')),
issued_at text not null default public.iso_now(),
expires_at text,
last_visit_at text,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
, card_code text, welcome_granted integer not null default 0, wallet_object_id text);
create table if not exists transactions (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
card_id text not null references cards(id) on delete cascade,
branch_id text references branches(id) on delete set null,
staff_id text references staff(id) on delete set null,
type text not null check (type in ('earn','redeem','adjust','refund')),
amount double precision not null default 0,
points integer not null default 0,
stamps integer not null default 0,
note text,
created_at text not null default public.iso_now()
, invoice_number text, approved_by_staff_id text references staff(id) on delete set null, points_after integer, stamps_after integer);
create table if not exists wallet_passes (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
card_id text not null references cards(id) on delete cascade,
platform text not null check (platform in ('apple','google')),
serial_number text not null,
pass_type_id text,
auth_token text,
status text not null default 'pending' check (status in ('pending','active','voided')),
last_pushed_at text,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now(), class_id text, object_id text, sync_status text not null default 'pending', last_error text, synced_at text,
unique (platform, serial_number)
);
create table if not exists platform_settings (
key text primary key,
label text,
value text,
is_secret integer not null default 0,
updated_by text references users(id) on delete set null,
updated_at text not null default public.iso_now()
);
create table if not exists platform_links (
id text primary key,
label text not null,
url text not null,
kind text not null default 'hosting' check (kind in ('hosting','domain','docs','other')),
is_active integer not null default 1,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
);
create table if not exists program_rewards (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
program_id text not null references programs(id) on delete cascade,
title text not null,
cost_points integer not null default 0,
description text,
sort_order integer not null default 0,
is_active integer not null default 1,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
);
create table if not exists cashier_attempts (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
branch_id text references branches(id) on delete set null,
staff_id text references staff(id) on delete set null,
card_id text references cards(id) on delete set null,
kind text not null check (kind in ('earn','redeem')),
amount double precision not null default 0,
invoice_number text,
reason text not null,
created_at text not null default public.iso_now()
);
create table if not exists wallet_sync_queue (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
card_id text not null references cards(id) on delete cascade,
platform text not null default 'google' check (platform in ('apple','google')),
reason text not null,
status text not null default 'queued' check (status in ('queued','sent','failed')),
created_at text not null default public.iso_now()
, attempts integer not null default 0, last_error text, next_attempt_at text, updated_at text);
create table if not exists "alerts" (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
type text not null default 'system'
check (type in ('low_balance','expiring_card','inactive_customer','system',
'card_velocity','cashier_rejections','cashier_outlier')),
title text not null,
body text,
severity text not null default 'info' check (severity in ('info','warning','critical')),
audience text not null default 'all' check (audience in ('owner','manager','all')),
is_read integer not null default 0,
dedupe_key text,
related_customer_id text references customers(id) on delete set null,
related_card_id text references cards(id) on delete set null,
created_at text not null default public.iso_now()
, closed_at text, closed_by text);
create table if not exists digests (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
day_key text not null,
recipient text,
subject text not null,
body_text text not null,
outbox_path text,
status text not null default 'written' check (status in ('written','sent','failed')),
error text,
created_at text not null,
updated_at text not null
);
create table if not exists wallet_messages (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
header text not null,
body text not null,
notify integer not null default 1,
created_by text,
created_at text not null
);
create table if not exists wallet_message_deliveries (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
message_id text not null references wallet_messages(id) on delete cascade,
card_id text not null,
object_id text not null,
message_type text not null default 'TEXT_AND_NOTIFY',
status text not null default 'queued' check (status in ('queued','sent','failed')),
attempts integer not null default 0,
last_error text,
next_attempt_at text,
sent_at text,
pruned integer not null default 0,
created_at text not null,
updated_at text not null
);
create table if not exists plans (
id text primary key,
name text not null,
price double precision not null default 0,
currency text not null default 'EGP',
branch_limit integer,
features text not null default '[]',
sort_order integer not null default 0,
is_active integer not null default 1
);
create table if not exists "subscriptions" (
id text primary key,
merchant_id text not null unique references merchants(id) on delete cascade,
plan_id text not null references plans(id),
plan text not null,
status text not null default 'trialing'
check (status in ('trialing','active','past_due','canceled')),
price_per_month double precision not null default 0,
currency text not null default 'EGP',
trial_ends_at text,
current_period_start text not null default public.iso_now(),
current_period_end text,
provider text not null default 'manual',
provider_ref text,
card_token text,
card_masked text,
card_brand text,
renewal_notice_for text,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
);
create table if not exists payments (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
plan_id text not null references plans(id),
amount_cents integer not null,
currency text not null,
kind text not null check (kind in ('checkout','renewal_link','renewal_card')),
provider text not null check (provider in ('paymob','test')),
status text not null default 'pending' check (status in ('pending','paid','failed')),
special_reference text not null unique,
provider_order_id text,
provider_txn_id text,
payment_url text,
error text,
paid_at text,
created_at text not null default public.iso_now(),
updated_at text not null default public.iso_now()
);
create table if not exists webhook_events (
id text primary key,
provider text not null,
event_key text not null unique,
received_at text not null default public.iso_now()
);
create table if not exists menu_sections (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
name_ar text not null,
name_en text,
sort_order integer not null default 0,
is_active integer not null default 1,
created_at text not null,
updated_at text not null
, icon text);
create table if not exists menu_items (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
section_id text not null references menu_sections(id) on delete cascade,
name_ar text not null,
name_en text,
description_ar text,
description_en text,
price double precision not null default 0,
image_url text,
is_available integer not null default 1,
sort_order integer not null default 0,
created_at text not null,
updated_at text not null
, badge text, prep_minutes integer, calories integer);
create table if not exists orders (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
branch_id text not null references branches(id) on delete cascade,
order_number integer not null,
mode text not null default 'dine_in',
table_label text,
customer_name text,
customer_phone text,
note text,
status text not null default 'new',
total double precision not null default 0,
created_at text not null,
updated_at text not null
, tracking_token text);
create table if not exists order_items (
id text primary key,
merchant_id text not null,
order_id text not null references orders(id) on delete cascade,
item_id text,
name_ar text not null,
name_en text,
unit_price double precision not null default 0,
qty integer not null default 1
, seq bigint generated by default as identity);
create table if not exists branch_tables (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
branch_id text not null references branches(id) on delete cascade,
label text not null,
sort_order integer not null default 0,
is_active integer not null default 1,
created_at text not null
);
create table if not exists waiter_calls (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
branch_id text not null references branches(id) on delete cascade,
table_label text,
status text not null default 'open',
created_at text not null,
done_at text
);
create table if not exists menu_item_option_groups (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
item_id text not null references menu_items(id) on delete cascade,
name_ar text not null,
name_en text,
kind text not null default 'single',
is_required integer not null default 0,
sort_order integer not null default 0
);
create table if not exists menu_item_options (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
group_id text not null references menu_item_option_groups(id) on delete cascade,
name_ar text not null,
name_en text,
price_delta double precision not null default 0,
is_default integer not null default 0,
sort_order integer not null default 0
);
create table if not exists order_item_options (
id text primary key,
merchant_id text not null references merchants(id) on delete cascade,
order_id text not null references orders(id) on delete cascade,
order_item_id text not null references order_items(id) on delete cascade,
group_name text not null,
option_name text not null,
price_delta double precision not null default 0
);
create table if not exists plan_prices (
plan_id text not null references plans(id) on delete cascade,
currency text not null,
price double precision not null,
primary key (plan_id, currency)
);
create table if not exists password_resets (
id text primary key,
user_id text not null references users(id) on delete cascade,
token_hash text not null unique,
expires_at text not null,
used_at text,
created_at text not null default public.iso_now()
);
create index if not exists sessions_user_idx on sessions(user_id);
create index if not exists branches_merchant_idx on branches(merchant_id);
create unique index if not exists branches_code_idx on branches(merchant_id, code) where code is not null;
create index if not exists staff_merchant_idx on staff(merchant_id);
create index if not exists staff_user_idx on staff(user_id);
create index if not exists staff_token_idx on staff(invite_token);
create index if not exists programs_merchant_idx on programs(merchant_id);
create index if not exists customers_merchant_idx on customers(merchant_id);
create index if not exists cards_merchant_idx on cards(merchant_id);
create index if not exists cards_customer_idx on cards(customer_id);
create index if not exists transactions_merchant_idx on transactions(merchant_id, created_at desc);
create index if not exists transactions_card_idx on transactions(card_id, created_at desc);
create index if not exists wallet_passes_merchant_idx on wallet_passes(merchant_id);
create unique index if not exists programs_slug_idx on programs(slug);
create index if not exists program_rewards_program_idx on program_rewards(program_id);
create unique index if not exists cards_code_idx on cards(card_code);
create unique index if not exists cards_customer_program_idx on cards(customer_id, program_id);
create unique index if not exists transactions_invoice_unique_idx
on transactions(merchant_id, invoice_number) where invoice_number is not null;
create index if not exists cashier_attempts_merchant_idx on cashier_attempts(merchant_id, created_at desc);
create index if not exists cashier_attempts_staff_idx on cashier_attempts(staff_id, created_at desc);
create index if not exists wallet_sync_queue_merchant_idx on wallet_sync_queue(merchant_id, created_at desc);
create index if not exists alerts_merchant_idx on alerts(merchant_id, created_at desc);
create unique index if not exists alerts_dedupe_idx on alerts(dedupe_key) where dedupe_key is not null;
create unique index if not exists wallet_passes_card_platform_idx
on wallet_passes(platform, card_id) where card_id is not null;
create index if not exists wallet_sync_queue_due_idx on wallet_sync_queue(status, next_attempt_at);
create unique index if not exists digests_merchant_day_idx on digests(merchant_id, day_key);
create index if not exists wallet_messages_merchant_idx on wallet_messages(merchant_id, created_at);
create index if not exists wallet_msg_del_status_idx on wallet_message_deliveries(status, next_attempt_at);
create index if not exists wallet_msg_del_card_idx on wallet_message_deliveries(card_id, sent_at);
create index if not exists payments_merchant_idx on payments(merchant_id, created_at desc);
create index if not exists payments_order_idx on payments(provider_order_id);
create unique index if not exists programs_slug_key on programs(slug) where slug is not null;
create unique index if not exists branches_menu_slug_key on branches(menu_slug) where menu_slug is not null;
create index if not exists menu_sections_merchant_idx on menu_sections(merchant_id);
create index if not exists menu_items_merchant_idx on menu_items(merchant_id);
create index if not exists menu_items_section_idx on menu_items(section_id);
create index if not exists orders_merchant_idx on orders(merchant_id, created_at);
create index if not exists orders_branch_idx on orders(branch_id, created_at);
create index if not exists order_items_order_idx on order_items(order_id);
create index if not exists idx_branch_tables_branch on branch_tables (branch_id);
create index if not exists idx_waiter_calls_open on waiter_calls (merchant_id, status, created_at);
create index if not exists idx_option_groups_item on menu_item_option_groups (item_id);
create index if not exists idx_order_item_options on order_item_options (order_id);
create unique index if not exists orders_tracking_token_idx on orders(tracking_token);
create index if not exists password_resets_user_idx on password_resets(user_id);
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('resend_api_key', 'Resend API key', null, 1, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('resend_from_email', 'Resend sender email', 'onboarding@resend.dev', 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('app_url', 'Public app URL', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('google_wallet_issuer_id', 'Google Wallet issuer ID', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('apple_wallet_pass_type_id', 'Apple Wallet pass type ID', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('google_wallet_sa_key', 'Google Wallet service account JSON', null, 1, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_api_key', 'Paymob secret key (API key, sent as: Token ...)', null, 1, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_public_key', 'Paymob public key (for the hosted checkout page)', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_integration_id', 'Paymob card integration ID', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_wallet_integration_id', 'Paymob e-wallet integration ID (optional)', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_moto_integration_id', 'Paymob MOTO integration ID (only for saved-card renewals)', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_iframe_id', 'Paymob iframe ID (optional, old hosted page)', null, 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_hmac_secret', 'Paymob HMAC secret', null, 1, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_billing_mode', 'Renewal mode: link (default) or saved_card', 'link', 0, null, public.iso_now()) on conflict do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at) values ('paymob_base_url', 'Paymob API base URL (default https://accept.paymob.com)', null, 0, null, public.iso_now()) on conflict do nothing;
insert into plans (id, name, price, currency, branch_limit, features, sort_order, is_active) values ('menu', 'باقة المنيو', 249, 'EGP', 1, '[]', 1, 1) on conflict do nothing;
insert into plans (id, name, price, currency, branch_limit, features, sort_order, is_active) values ('orders', 'باقة المنيو + الطلبات', 449, 'EGP', 3, '[]', 2, 1) on conflict do nothing;
insert into plans (id, name, price, currency, branch_limit, features, sort_order, is_active) values ('loyalty', 'باقة المنيو + الطلبات + الولاء', 699, 'EGP', null, '["loyalty","wallet_messages","daily_digest"]', 3, 1) on conflict do nothing;
insert into plan_prices (plan_id, currency, price) values ('menu', 'EGP', 249) on conflict do nothing;
insert into plan_prices (plan_id, currency, price) values ('orders', 'EGP', 449) on conflict do nothing;
insert into plan_prices (plan_id, currency, price) values ('loyalty', 'EGP', 699) on conflict do nothing;
create table if not exists _migrations (
name text primary key,
applied_at text not null default public.iso_now()
);
