-- Quantity offers, as two more kinds of order offer:
--   buy_x_get_y : buy X, get Y free (the cheapest of each group), of the same item
--                 or of any items in a chosen set
--   bundle_price: any N items of a chosen set for one price
-- The set is sections and/or items (ids, comma separated); empty means the whole
-- menu. What they take off is written on the order like any order offer.
alter table order_offers drop constraint if exists order_offers_type_check;
alter table order_offers add constraint order_offers_type_check
  check (type in ('free_delivery', 'order_discount', 'gift', 'buy_x_get_y', 'bundle_price'));
alter table order_offers add column if not exists buy_qty integer;
alter table order_offers add column if not exists get_qty integer;
alter table order_offers add column if not exists bundle_qty integer;
alter table order_offers add column if not exists bundle_price numeric(12,2);
alter table order_offers add column if not exists same_item integer not null default 0;
alter table order_offers add column if not exists target_sections text;
alter table order_offers add column if not exists target_items text;
