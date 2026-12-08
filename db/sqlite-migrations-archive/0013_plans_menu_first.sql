-- Reposition the product: the digital menu and orders are the paid service,
-- loyalty is the add-on. Existing subscriptions are moved onto the new plans
-- before the old rows go, so no shop loses its subscription.

insert or ignore into plans (id, name, price, currency, branch_limit, features, sort_order) values
  ('menu',    'باقة المنيو',                 249, 'EGP', 1,    '[]', 1),
  ('orders',  'باقة المنيو + الطلبات',       449, 'EGP', 3,    '[]', 2),
  ('loyalty', 'باقة المنيو + الطلبات + الولاء', 699, 'EGP', null, '["loyalty","wallet_messages","daily_digest"]', 3);

update subscriptions set plan_id = 'menu'    where plan_id = 'starter';
update subscriptions set plan_id = 'loyalty' where plan_id = 'professional';
update subscriptions set plan_id = 'loyalty' where plan_id = 'business';
update subscriptions set plan = plan_id;

delete from plans where id in ('starter', 'professional', 'business');
