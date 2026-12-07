-- In-store orders: the customer builds a cart on the menu page and sends it to
-- the counter. No online payment, no delivery: the money is settled in the shop.

create table if not exists orders (
  id             text primary key,
  merchant_id    text not null references merchants(id) on delete cascade,
  branch_id      text not null references branches(id) on delete cascade,
  order_number   integer not null,
  mode           text not null default 'dine_in',
  table_label    text,
  customer_name  text,
  customer_phone text,
  note           text,
  status         text not null default 'new',
  total          real not null default 0,
  created_at     text not null,
  updated_at     text not null
);

create index if not exists orders_merchant_idx on orders(merchant_id, created_at);
create index if not exists orders_branch_idx on orders(branch_id, created_at);

create table if not exists order_items (
  id         text primary key,
  merchant_id text not null,
  order_id   text not null references orders(id) on delete cascade,
  item_id    text,
  name_ar    text not null,
  name_en    text,
  unit_price real not null default 0,
  qty        integer not null default 1
);

create index if not exists order_items_order_idx on order_items(order_id);
