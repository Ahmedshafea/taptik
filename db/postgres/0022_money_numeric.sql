-- Money is stored exactly, to the piastre/halala, instead of as floating point
-- (audit DESIGN-01). numeric(12,2) holds up to 9,999,999,999.99. Every value
-- stored so far had at most two decimals (checked before this ran), so the
-- round() changes nothing. The app reads numeric back as a JS number (db.ts), so
-- no code changes with it; sums done in SQL are now exact, and a total worked
-- out in JS is rounded to two decimals when it is stored.
-- Rates (programs.points_per_currency, currency_per_point) stay floating point.
alter table cards                 alter column balance            type numeric(12,2) using round(balance::numeric, 2);
alter table cashier_attempts      alter column amount             type numeric(12,2) using round(amount::numeric, 2);
alter table customers             alter column total_spent        type numeric(12,2) using round(total_spent::numeric, 2);
alter table menu_item_options     alter column price_delta        type numeric(12,2) using round(price_delta::numeric, 2);
alter table menu_items            alter column price              type numeric(12,2) using round(price::numeric, 2);
alter table order_item_options    alter column price_delta        type numeric(12,2) using round(price_delta::numeric, 2);
alter table order_items           alter column unit_price         type numeric(12,2) using round(unit_price::numeric, 2);
alter table orders                alter column delivery_fee       type numeric(12,2) using round(delivery_fee::numeric, 2);
alter table orders                alter column total              type numeric(12,2) using round(total::numeric, 2);
alter table plan_prices           alter column price              type numeric(12,2) using round(price::numeric, 2);
alter table plans                 alter column price              type numeric(12,2) using round(price::numeric, 2);
alter table programs              alter column max_invoice_amount type numeric(12,2) using round(max_invoice_amount::numeric, 2);
alter table subscriptions         alter column custom_price       type numeric(12,2) using round(custom_price::numeric, 2);
alter table subscriptions         alter column price_per_month    type numeric(12,2) using round(price_per_month::numeric, 2);
alter table transactions          alter column amount             type numeric(12,2) using round(amount::numeric, 2);
