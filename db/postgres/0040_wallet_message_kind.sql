-- A wallet message is sent by hand ('manual') or automatically to customers who have not visited for a while ('winback').
-- audience_days: sent only to cards with no visit for that many days (null: every card).
alter table wallet_messages add column if not exists kind text not null default 'manual';
alter table wallet_messages add column if not exists audience_days integer;
create index if not exists wallet_messages_kind_idx on wallet_messages(merchant_id, kind, created_at);
