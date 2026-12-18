-- An intro price per plan: the first months cost less than the plan's price.
-- intro_months = 0 (the default) means the plan has no intro offer.
alter table plan_prices add column if not exists intro_price double precision;
alter table plan_prices add column if not exists intro_months integer not null default 0;

-- How many months a checkout paid for at the intro price, so the payment
-- callback knows to set the subscription's intro window. 0 = a normal month.
alter table payments add column if not exists intro_months integer not null default 0;
