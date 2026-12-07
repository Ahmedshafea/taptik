-- ============================================================
--  Phase 3: the cashier screen
--  One operation function (src/lib/cashier.ts) runs every earn
--  and redeem inside a real SQLite transaction. This migration
--  adds what those checks need.
-- ============================================================

-- points are floor(amount / currency_per_point); the old column was
-- "points per unit", so it is converted here and kept in sync on save
alter table programs add column currency_per_point real not null default 1;
update programs set currency_per_point = case
  when points_per_currency is not null and points_per_currency > 0 then round(1.0 / points_per_currency, 4)
  else 1 end;

-- which manager approved an amount above the program maximum
alter table transactions add column approved_by_staff_id text references staff(id) on delete set null;

-- an invoice number can only be used once per merchant
create unique index if not exists transactions_invoice_unique_idx
  on transactions(merchant_id, invoice_number) where invoice_number is not null;

-- every rejected attempt, so a cashier's day can be reviewed
create table if not exists cashier_attempts (
  id             text primary key,
  merchant_id    text not null references merchants(id) on delete cascade,
  branch_id      text references branches(id) on delete set null,
  staff_id       text references staff(id) on delete set null,
  card_id        text references cards(id) on delete set null,
  kind           text not null check (kind in ('earn','redeem')),
  amount         real not null default 0,
  invoice_number text,
  reason         text not null,
  created_at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists cashier_attempts_merchant_idx on cashier_attempts(merchant_id, created_at desc);
create index if not exists cashier_attempts_staff_idx on cashier_attempts(staff_id, created_at desc);

-- updateWalletPass stub: intent recorded until wallet issuance exists
create table if not exists wallet_sync_queue (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  card_id     text not null references cards(id) on delete cascade,
  platform    text not null default 'google' check (platform in ('apple','google')),
  reason      text not null,
  status      text not null default 'queued' check (status in ('queued','sent','failed')),
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists wallet_sync_queue_merchant_idx on wallet_sync_queue(merchant_id, created_at desc);

-- alerts need new types and a dedupe key, so the table is rebuilt
create table alerts_new (
  id                  text primary key,
  merchant_id         text not null references merchants(id) on delete cascade,
  type                text not null default 'system'
                      check (type in ('low_balance','expiring_card','inactive_customer','system',
                                      'card_velocity','cashier_rejections','cashier_outlier')),
  title               text not null,
  body                text,
  severity            text not null default 'info' check (severity in ('info','warning','critical')),
  audience            text not null default 'all' check (audience in ('owner','manager','all')),
  is_read             integer not null default 0,
  dedupe_key          text,
  related_customer_id text references customers(id) on delete set null,
  related_card_id     text references cards(id) on delete set null,
  created_at          text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

insert into alerts_new (id, merchant_id, type, title, body, severity, audience, is_read,
                        related_customer_id, related_card_id, created_at)
select id, merchant_id, type, title, body, severity, audience, is_read,
       related_customer_id, related_card_id, created_at
from alerts;

drop table alerts;
alter table alerts_new rename to alerts;

create index if not exists alerts_merchant_idx on alerts(merchant_id, created_at desc);
create unique index if not exists alerts_dedupe_idx on alerts(dedupe_key) where dedupe_key is not null;
