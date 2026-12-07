-- ============================================================
--  Phase 4: Google Wallet (Loyalty) issuance
--  Everything here is optional: with no issuer ID and no
--  service account key the app behaves exactly as before.
-- ============================================================

-- one LoyaltyClass per program, remembered so updates PATCH the same id
alter table programs add column wallet_class_id text;
alter table programs add column wallet_class_status text;      -- synced | failed
alter table programs add column wallet_class_error text;
alter table programs add column wallet_class_synced_at text;

-- one LoyaltyObject per card
alter table cards add column wallet_object_id text;

-- wallet_passes: what was last pushed for this card
alter table wallet_passes add column class_id text;
alter table wallet_passes add column object_id text;
alter table wallet_passes add column sync_status text not null default 'pending';
alter table wallet_passes add column last_error text;
alter table wallet_passes add column synced_at text;

create unique index if not exists wallet_passes_card_platform_idx
  on wallet_passes(platform, card_id) where card_id is not null;

-- retry queue: a failed push is retried with backoff, never shown to the cashier
alter table wallet_sync_queue add column attempts integer not null default 0;
alter table wallet_sync_queue add column last_error text;
alter table wallet_sync_queue add column next_attempt_at text;
alter table wallet_sync_queue add column updated_at text;

create index if not exists wallet_sync_queue_due_idx on wallet_sync_queue(status, next_attempt_at);

-- where the admin page keeps the optional credentials (env wins over these)
insert or ignore into platform_settings (key, label, value, is_secret, updated_by, updated_at)
values ('google_wallet_issuer_id', 'Google Wallet Issuer ID', null, 0, null, (strftime('%Y-%m-%dT%H:%M:%fZ','now')));

insert or ignore into platform_settings (key, label, value, is_secret, updated_by, updated_at)
values ('google_wallet_sa_key', 'Google Wallet service account JSON', null, 1, null, (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
