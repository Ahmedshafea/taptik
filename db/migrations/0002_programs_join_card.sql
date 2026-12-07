-- ============================================================
--  Phase 2: program editor, join links + QR, public web card
--  Same rules: local SQLite file, merchant_id on every tenant
--  table, isolation enforced in src/lib/repo.ts.
-- ============================================================

-- Program editor fields -------------------------------------------------
alter table programs add column slug text;
alter table programs add column logo_url text;
alter table programs add column background_color text not null default '#0f172a';
alter table programs add column text_color text not null default '#ffffff';
alter table programs add column terms text;
alter table programs add column min_minutes_between_stamps integer not null default 30;
alter table programs add column max_invoice_amount real;
alter table programs add column invoice_required integer not null default 0;
alter table programs add column welcome_points integer not null default 0;
alter table programs add column join_enabled integer not null default 1;

-- every program gets a permanent public join slug
update programs set slug = 'program-' || lower(hex(randomblob(4))) where slug is null;
create unique index if not exists programs_slug_idx on programs(slug);

-- points program rewards table -----------------------------------------
create table if not exists program_rewards (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  program_id  text not null references programs(id) on delete cascade,
  title       text not null,
  cost_points integer not null default 0,
  description text,
  sort_order  integer not null default 0,
  is_active   integer not null default 1,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists program_rewards_program_idx on program_rewards(program_id);

-- customer record: opt-in + the seam for a future Google sign-in -------
alter table customers add column marketing_opt_in integer not null default 0;
alter table customers add column auth_provider text not null default 'local';
alter table customers add column external_id text;

-- web card: long unguessable code, one card per customer per program ---
alter table cards add column card_code text;
alter table cards add column welcome_granted integer not null default 0;
update cards set card_code = lower(hex(randomblob(24))) where card_code is null;
create unique index if not exists cards_code_idx on cards(card_code);
create unique index if not exists cards_customer_program_idx on cards(customer_id, program_id);

-- cashier protection settings ------------------------------------------
alter table transactions add column invoice_number text;
