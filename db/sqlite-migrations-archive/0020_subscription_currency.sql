-- A subscription is always priced in the merchant's own currency, never in the
-- plan's default currency. Old rows carried whatever the plan said (often EGP
-- for a Saudi shop), so they are re-priced from plan_prices for the shop's
-- currency. A plan with no price in that currency gets 0, which the screens show
-- as "priced soon" instead of a number in a currency the shop cannot pay.
update subscriptions
   set currency = coalesce((select m.currency from merchants m where m.id = subscriptions.merchant_id), currency);

update subscriptions
   set price_per_month = coalesce(
     (select pp.price from plan_prices pp
       where pp.plan_id = subscriptions.plan_id and pp.currency = subscriptions.currency), 0);
