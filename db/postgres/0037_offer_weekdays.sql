-- Offers that repeat on chosen days of the week (Friday offer, weekend offer):
-- the days as numbers 0 (Sunday) to 6 (Saturday), comma separated; null or ''
-- means every day, as before. Works with the daily hours already there.
alter table offers add column if not exists weekdays text;
alter table order_offers add column if not exists weekdays text;
