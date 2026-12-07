-- Phase 6: plans, subscriptions with a real lifecycle, payments, webhook log, Paymob settings.

create table if not exists plans (
  id           text primary key,
  name         text not null,
  price        real not null default 0,          -- major units per month (not cents)
  currency     text not null default 'EGP',      -- must match the Paymob integration's currency
  branch_limit integer,                          -- null = unlimited
  features     text not null default '[]',       -- JSON array of feature keys
  sort_order   integer not null default 0,
  is_active    integer not null default 1
);

insert or ignore into plans (id, name, price, currency, branch_limit, features, sort_order) values
  ('starter',      'Starter',      199, 'EGP', 1,    '[]', 1),
  ('professional', 'Professional', 499, 'EGP', 5,    '["csv_export","wallet_messages","daily_digest"]', 2),
  ('business',     'Business',     999, 'EGP', null, '["csv_export","wallet_messages","daily_digest"]', 3);

create table subscriptions_new (
  id                   text primary key,
  merchant_id          text not null unique references merchants(id) on delete cascade,
  plan_id              text not null references plans(id),
  plan                 text not null,                       -- kept equal to plan_id for old readers
  status               text not null default 'trialing'
                       check (status in ('trialing','active','past_due','canceled')),
  price_per_month      real not null default 0,
  currency             text not null default 'EGP',
  trial_ends_at        text,
  current_period_start text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  current_period_end   text,                                 -- access runs until this instant
  provider             text not null default 'manual',
  provider_ref         text,
  card_token           text,                                 -- Paymob saved-card token (never the card number)
  card_masked          text,
  card_brand           text,
  renewal_notice_for   text,                                 -- period end a renewal link was already made for
  created_at           text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- every existing shop gets a fresh 14 day trial on the professional features
insert into subscriptions_new (id, merchant_id, plan_id, plan, status, price_per_month, currency,
                               trial_ends_at, current_period_start, current_period_end, provider, created_at, updated_at)
select id, merchant_id, 'professional', 'professional', 'trialing', 499, 'EGP',
       strftime('%Y-%m-%dT%H:%M:%fZ','now','+14 days'), strftime('%Y-%m-%dT%H:%M:%fZ','now'),
       strftime('%Y-%m-%dT%H:%M:%fZ','now','+14 days'), 'trial', created_at, updated_at
from subscriptions;

drop table subscriptions;
alter table subscriptions_new rename to subscriptions;

create table if not exists payments (
  id                text primary key,
  merchant_id       text not null references merchants(id) on delete cascade,
  plan_id           text not null references plans(id),
  amount_cents      integer not null,
  currency          text not null,
  kind              text not null check (kind in ('checkout','renewal_link','renewal_card')),
  provider          text not null check (provider in ('paymob','test')),
  status            text not null default 'pending' check (status in ('pending','paid','failed')),
  special_reference text not null unique,
  provider_order_id text,
  provider_txn_id   text,
  payment_url       text,
  error             text,
  paid_at           text,
  created_at        text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists payments_merchant_idx on payments(merchant_id, created_at desc);
create index if not exists payments_order_idx on payments(provider_order_id);

-- one row per accepted callback, so a repeated callback changes nothing
create table if not exists webhook_events (
  id          text primary key,
  provider    text not null,
  event_key   text not null unique,
  received_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

insert or ignore into platform_settings (key, label, value, is_secret) values
  ('paymob_api_key',               'Paymob secret key (API key, sent as: Token ...)', null, 1),
  ('paymob_public_key',            'Paymob public key (for the hosted checkout page)', null, 0),
  ('paymob_integration_id',        'Paymob card integration ID', null, 0),
  ('paymob_wallet_integration_id', 'Paymob e-wallet integration ID (optional)', null, 0),
  ('paymob_moto_integration_id',   'Paymob MOTO integration ID (only for saved-card renewals)', null, 0),
  ('paymob_iframe_id',             'Paymob iframe ID (optional, old hosted page)', null, 0),
  ('paymob_hmac_secret',           'Paymob HMAC secret', null, 1),
  ('paymob_billing_mode',          'Renewal mode: link (default) or saved_card', 'link', 0),
  ('paymob_base_url',              'Paymob API base URL (default https://accept.paymob.com)', null, 0);
