-- The delivery area the guest picked (from the shop's delivery zones), kept on the order
-- for the shop's reports. Orders before this have none.
alter table orders add column if not exists delivery_zone text;
