-- branch tables (for the table QR + table picker), waiter calls, and item option groups

create table if not exists branch_tables (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  branch_id   text not null references branches(id) on delete cascade,
  label       text not null,
  sort_order  integer not null default 0,
  is_active   integer not null default 1,
  created_at  text not null
);

create index if not exists idx_branch_tables_branch on branch_tables (branch_id);

create table if not exists waiter_calls (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  branch_id   text not null references branches(id) on delete cascade,
  table_label text,
  status      text not null default 'open',
  created_at  text not null,
  done_at     text
);

create index if not exists idx_waiter_calls_open on waiter_calls (merchant_id, status, created_at);

create table if not exists menu_item_option_groups (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  item_id     text not null references menu_items(id) on delete cascade,
  name_ar     text not null,
  name_en     text,
  kind        text not null default 'single',
  is_required integer not null default 0,
  sort_order  integer not null default 0
);

create index if not exists idx_option_groups_item on menu_item_option_groups (item_id);

create table if not exists menu_item_options (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  group_id    text not null references menu_item_option_groups(id) on delete cascade,
  name_ar     text not null,
  name_en     text,
  price_delta real not null default 0,
  is_default  integer not null default 0,
  sort_order  integer not null default 0
);

create table if not exists order_item_options (
  id             text primary key,
  merchant_id    text not null references merchants(id) on delete cascade,
  order_id       text not null references orders(id) on delete cascade,
  order_item_id  text not null references order_items(id) on delete cascade,
  group_name     text not null,
  option_name    text not null,
  price_delta    real not null default 0
);

create index if not exists idx_order_item_options on order_item_options (order_id);
