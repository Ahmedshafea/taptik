-- ============================================================
--  Phase 5: dashboard, log, alerts, daily digest, wallet messages
-- ============================================================

-- closing an alert keeps who/when (is_read stays the "open" switch)
alter table alerts add column closed_at text;
alter table alerts add column closed_by text;

-- one row per merchant per day; the exact text is kept so it can be read in the app
create table if not exists digests (
  id           text primary key,
  merchant_id  text not null references merchants(id) on delete cascade,
  day_key      text not null,
  recipient    text,
  subject      text not null,
  body_text    text not null,
  outbox_path  text,
  status       text not null default 'written' check (status in ('written','sent','failed')),
  error        text,
  created_at   text not null,
  updated_at   text not null
);
create unique index if not exists digests_merchant_day_idx on digests(merchant_id, day_key);

-- an offer written by the owner, sent to every wallet card with addMessage
create table if not exists wallet_messages (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  header      text not null,
  body        text not null,
  notify      integer not null default 1,
  created_by  text,
  created_at  text not null
);
create index if not exists wallet_messages_merchant_idx on wallet_messages(merchant_id, created_at);

create table if not exists wallet_message_deliveries (
  id           text primary key,
  merchant_id  text not null references merchants(id) on delete cascade,
  message_id   text not null references wallet_messages(id) on delete cascade,
  card_id      text not null,
  object_id    text not null,
  message_type text not null default 'TEXT_AND_NOTIFY',
  status       text not null default 'queued' check (status in ('queued','sent','failed')),
  attempts     integer not null default 0,
  last_error   text,
  next_attempt_at text,
  sent_at      text,
  pruned       integer not null default 0,
  created_at   text not null,
  updated_at   text not null
);
create index if not exists wallet_msg_del_status_idx on wallet_message_deliveries(status, next_attempt_at);
create index if not exists wallet_msg_del_card_idx on wallet_message_deliveries(card_id, sent_at);
