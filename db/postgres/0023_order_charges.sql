-- Service and VAT on orders. The rates are copied onto each order when it is
-- placed, so a later change in the shop's settings never changes an old receipt,
-- and items a guest adds to an order they already sent are charged the same way.
alter table orders add column if not exists service_amount numeric(12,2) not null default 0;
alter table orders add column if not exists tax_amount     numeric(12,2) not null default 0;
alter table orders add column if not exists service_rate   numeric(5,2)  not null default 0;
alter table orders add column if not exists tax_rate       numeric(5,2)  not null default 0;
-- 1: the menu prices already included service and VAT; the amounts above are the part of the price they make up
alter table orders add column if not exists charges_included integer not null default 0;
