-- Plan prices per currency. A shop only ever sees prices in its own currency;
-- a currency with no row yet shows "coming soon" instead of another country's money.
create table if not exists plan_prices (
  plan_id  text not null references plans(id) on delete cascade,
  currency text not null,
  price    real not null,
  primary key (plan_id, currency)
);

insert or ignore into plan_prices (plan_id, currency, price)
select id, currency, price from plans;
