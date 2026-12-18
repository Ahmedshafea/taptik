-- When a subscription's intro price stops. Null = the shop never had an intro
-- offer, or it has already paid full price. Renewals read the plan's full price
-- once this date is behind them.
alter table subscriptions add column if not exists intro_ends_at text;

-- What the shop paid per month during the intro, kept for the billing screen.
alter table subscriptions add column if not exists intro_price double precision;
