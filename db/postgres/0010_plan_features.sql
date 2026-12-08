-- Plans, December 2026: three plans that each add one thing.
--   menu    (99 EGP)  : the menu and its QR code, one branch
--   orders  (249 EGP) : + ordering (table, pickup, delivery), waiter call,
--                       orders board, log and CSV, daily summary; 3 branches
--   loyalty (399 EGP) : + loyalty programmes and customers; branches unlimited
-- A trial unlocks everything (see lib/billing/entitlements.ts).
update plans set name = 'باقة المنيو', price = 99, features = '[]', branch_limit = 1, sort_order = 1
 where id = 'menu';
update plans set name = 'باقة المنيو والطلبات', price = 249,
       features = '["orders","csv_export","daily_digest"]', branch_limit = 3, sort_order = 2
 where id = 'orders';
update plans set name = 'الباقة الكاملة', price = 399,
       features = '["orders","csv_export","daily_digest","loyalty","wallet_messages"]', branch_limit = null, sort_order = 3
 where id = 'loyalty';

update plan_prices set price = 99 where plan_id = 'menu' and currency = 'EGP';
update plan_prices set price = 249 where plan_id = 'orders' and currency = 'EGP';
update plan_prices set price = 399 where plan_id = 'loyalty' and currency = 'EGP';

-- Payments taken by hand (InstaPay, Vodafone Cash, cash) are recorded by the
-- platform admin with provider 'manual' until online payment is switched on.
alter table payments drop constraint if exists payments_provider_check;
alter table payments add constraint payments_provider_check check (provider in ('paymob','test','manual'));
