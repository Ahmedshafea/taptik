-- ============================================================
--  Loyalty Cards SaaS - SQLite schema (local file database)
--  Applied by: npm run db:migrate  (also runs before npm run dev)
--  Every tenant table carries merchant_id and is filtered by it
--  in the application data layer (see src/lib/repo.ts).
-- ============================================================

create table if not exists users (
  id            text primary key,
  email         text not null unique,
  password_hash text not null,
  full_name     text,
  created_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists sessions (
  id         text primary key,
  user_id    text not null references users(id) on delete cascade,
  expires_at text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists sessions_user_idx on sessions(user_id);

create table if not exists merchants (
  id                   text primary key,
  name                 text not null,
  slug                 text unique,
  country              text not null default 'SA',
  currency             text not null default 'SAR',
  phone                text,
  email                text,
  logo_url             text,
  timezone             text not null default 'Asia/Riyadh',
  default_locale       text not null default 'ar',
  onboarding_completed integer not null default 0,
  created_at           text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists branches (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  name        text not null,
  code        text,
  address     text,
  city        text,
  country     text,
  phone       text,
  is_active   integer not null default 1,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists branches_merchant_idx on branches(merchant_id);
create unique index if not exists branches_code_idx on branches(merchant_id, code) where code is not null;

create table if not exists staff (
  id                text primary key,
  merchant_id       text not null references merchants(id) on delete cascade,
  user_id           text unique references users(id) on delete set null,
  email             text not null,
  full_name         text,
  phone             text,
  role              text not null default 'cashier' check (role in ('owner','manager','cashier')),
  branch_id         text references branches(id) on delete set null,
  status            text not null default 'invited' check (status in ('invited','active','disabled')),
  is_platform_admin integer not null default 0,
  invite_token      text not null unique,
  invited_at        text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  accepted_at       text,
  created_at        text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (merchant_id, email)
);

create index if not exists staff_merchant_idx on staff(merchant_id);
create index if not exists staff_user_idx on staff(user_id);
create index if not exists staff_token_idx on staff(invite_token);

create table if not exists programs (
  id                  text primary key,
  merchant_id         text not null references merchants(id) on delete cascade,
  name                text not null,
  description         text,
  type                text not null default 'points' check (type in ('points','stamps','cashback')),
  points_per_currency real not null default 1,
  stamps_required     integer,
  reward_title        text,
  reward_description  text,
  reward_cost_points  integer not null default 100,
  is_active           integer not null default 1,
  created_at          text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists programs_merchant_idx on programs(merchant_id);

create table if not exists customers (
  id           text primary key,
  merchant_id  text not null references merchants(id) on delete cascade,
  full_name    text not null,
  phone        text not null,
  email        text,
  birthday     text,
  notes        text,
  total_visits integer not null default 0,
  total_spent  real not null default 0,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (merchant_id, phone)
);

create index if not exists customers_merchant_idx on customers(merchant_id);

create table if not exists cards (
  id            text primary key,
  merchant_id   text not null references merchants(id) on delete cascade,
  customer_id   text not null references customers(id) on delete cascade,
  program_id    text not null references programs(id),
  card_number   text not null unique,
  points        integer not null default 0,
  stamps        integer not null default 0,
  balance       real not null default 0,
  status        text not null default 'active' check (status in ('active','suspended','expired')),
  issued_at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at    text,
  last_visit_at text,
  created_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists cards_merchant_idx on cards(merchant_id);
create index if not exists cards_customer_idx on cards(customer_id);

create table if not exists transactions (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  card_id     text not null references cards(id) on delete cascade,
  branch_id   text references branches(id) on delete set null,
  staff_id    text references staff(id) on delete set null,
  type        text not null check (type in ('earn','redeem','adjust','refund')),
  amount      real not null default 0,
  points      integer not null default 0,
  stamps      integer not null default 0,
  note        text,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists transactions_merchant_idx on transactions(merchant_id, created_at desc);
create index if not exists transactions_card_idx on transactions(card_id, created_at desc);

create table if not exists wallet_passes (
  id             text primary key,
  merchant_id    text not null references merchants(id) on delete cascade,
  card_id        text not null references cards(id) on delete cascade,
  platform       text not null check (platform in ('apple','google')),
  serial_number  text not null,
  pass_type_id   text,
  auth_token     text,
  status         text not null default 'pending' check (status in ('pending','active','voided')),
  last_pushed_at text,
  created_at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique (platform, serial_number)
);

create index if not exists wallet_passes_merchant_idx on wallet_passes(merchant_id);

create table if not exists alerts (
  id                  text primary key,
  merchant_id         text not null references merchants(id) on delete cascade,
  type                text not null default 'system'
                      check (type in ('low_balance','expiring_card','inactive_customer','system')),
  title               text not null,
  body                text,
  severity            text not null default 'info' check (severity in ('info','warning','critical')),
  audience            text not null default 'all' check (audience in ('owner','manager','all')),
  is_read             integer not null default 0,
  related_customer_id text references customers(id) on delete set null,
  related_card_id     text references cards(id) on delete set null,
  created_at          text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists alerts_merchant_idx on alerts(merchant_id, created_at desc);

create table if not exists subscriptions (
  id                   text primary key,
  merchant_id          text not null unique references merchants(id) on delete cascade,
  plan                 text not null default 'free' check (plan in ('free','starter','pro')),
  status               text not null default 'trialing'
                       check (status in ('trialing','active','past_due','canceled')),
  price_per_month      real not null default 0,
  currency             text not null default 'SAR',
  trial_ends_at        text,
  current_period_start text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  current_period_end   text,
  provider             text not null default 'manual',
  provider_ref         text,
  created_at           text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Platform owner area: provider keys (kept on the server, masked in the UI)
create table if not exists platform_settings (
  key        text primary key,
  label      text,
  value      text,
  is_secret  integer not null default 0,
  updated_by text references users(id) on delete set null,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Platform owner area: hosting / domain links
create table if not exists platform_links (
  id         text primary key,
  label      text not null,
  url        text not null,
  kind       text not null default 'hosting' check (kind in ('hosting','domain','docs','other')),
  is_active  integer not null default 1,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

insert or ignore into platform_settings (key, label, value, is_secret) values
  ('resend_api_key', 'Resend API key', null, 1),
  ('resend_from_email', 'Resend sender email', 'onboarding@resend.dev', 0),
  ('app_url', 'Public app URL', 'http://localhost:3000', 0),
  ('google_wallet_issuer_id', 'Google Wallet issuer ID', null, 0),
  ('apple_wallet_pass_type_id', 'Apple Wallet pass type ID', null, 0);
