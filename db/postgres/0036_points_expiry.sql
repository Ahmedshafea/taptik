-- Points (or stamps) that expire when a customer stops coming.
--   programs.points_expire_months  null: never expire (as before); else months
--                                   since the card's last earn or reward
--   transactions type 'expire'      the balance taken off when it expired
alter table programs add column if not exists points_expire_months integer;
alter table transactions drop constraint if exists transactions_type_check;
alter table transactions add constraint transactions_type_check
  check (type in ('earn', 'redeem', 'adjust', 'refund', 'expire'));
