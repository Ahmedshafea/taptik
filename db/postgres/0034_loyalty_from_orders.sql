-- Loyalty from menu orders, and reversals.
--   transactions.order_id     the menu order an earn came from: one earn per order
--   transactions.reverses_id  the earn a refund takes back: one refund per earn
--   programs.earn_from_orders the shop's switch (on by default)
alter table transactions add column if not exists order_id text;
alter table transactions add column if not exists reverses_id text;
alter table programs add column if not exists earn_from_orders integer not null default 1;

create unique index if not exists transactions_order_earn_idx
  on transactions (merchant_id, order_id) where order_id is not null and type = 'earn';
create unique index if not exists transactions_reverses_idx
  on transactions (reverses_id) where reverses_id is not null;
