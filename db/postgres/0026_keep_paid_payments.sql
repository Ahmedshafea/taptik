-- Money that was really collected stays on record after its shop is deleted:
-- the payment keeps the shop's name, and its shop link becomes empty instead of
-- the row going with the shop. (Waiting, failed and test payments are deleted
-- with the shop by the application before the shop row goes.)
alter table payments add column if not exists merchant_name text;
alter table payments alter column merchant_id drop not null;
alter table payments drop constraint if exists payments_merchant_id_fkey;
alter table payments add constraint payments_merchant_id_fkey
  foreign key (merchant_id) references merchants(id) on delete set null;
