-- Everything about a plan is set from the admin console (December 2026):
-- English name, a one-line description in both languages, its own free trial
-- length, the "most popular" flag, and optional limits. An empty limit means
-- no limit. The trial moves from one platform-wide setting into each plan.
alter table plans add column if not exists name_en text;
alter table plans add column if not exists tagline text;
alter table plans add column if not exists tagline_en text;
alter table plans add column if not exists trial_days integer not null default 0;
alter table plans add column if not exists is_featured integer not null default 0;
alter table plans add column if not exists item_limit integer;
alter table plans add column if not exists staff_limit integer;
alter table plans add column if not exists table_limit integer;
alter table plans add column if not exists customer_limit integer;

-- the names and lines the site showed until now, so nothing changes on screen
update plans set name = 'باقة المنيو', name_en = coalesce(name_en, 'Menu'),
       tagline = coalesce(tagline, 'للي عايز منيو بس'), tagline_en = coalesce(tagline_en, 'Just the menu')
 where id = 'menu';
update plans set name = 'باقة المنيو والطلبات', name_en = coalesce(name_en, 'Menu & Orders'),
       tagline = coalesce(tagline, 'منيو + طلبات ودليفري'), tagline_en = coalesce(tagline_en, 'Menu + orders and delivery'),
       is_featured = 1
 where id = 'orders';
update plans set name = 'الباقة الكاملة', name_en = coalesce(name_en, 'Full plan'),
       tagline = coalesce(tagline, 'كل حاجة + كارت ولاء'), tagline_en = coalesce(tagline_en, 'Everything + loyalty card')
 where id = 'loyalty';

-- the old platform-wide trial becomes every plan's trial, then goes away
update plans set trial_days = least(90, greatest(0, coalesce(
  (select nullif(value, '')::integer from platform_settings where key = 'trial_days' and value ~ '^[0-9]+$'), 0)));
delete from platform_settings where key = 'trial_days';
