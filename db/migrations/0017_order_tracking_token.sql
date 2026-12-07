-- Public order pages used to be reachable by counting order numbers. Each order
-- now carries its own random tracking token, and the public page needs it.
alter table orders add column tracking_token text;
update orders set tracking_token = lower(hex(randomblob(16))) where tracking_token is null;
create unique index if not exists orders_tracking_token_idx on orders(tracking_token);
