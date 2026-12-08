-- Delivery orders: the customer's address and the fixed fee charged on top.
-- loyalty_card_code: a card made from this order, so its tracking page can link to it.
alter table orders add column if not exists delivery_address text;
alter table orders add column if not exists delivery_fee double precision not null default 0;
alter table orders add column if not exists loyalty_card_code text;
