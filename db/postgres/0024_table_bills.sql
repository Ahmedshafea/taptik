-- Table bills: a dine-in table's unpaid orders are one bill, closed by the staff
-- when the guests pay. A guest can ask for the bill from their order page.
alter table orders add column if not exists paid_at text;
alter table orders add column if not exists paid_by text references staff(id) on delete set null;
-- 'cash' or 'card'
alter table orders add column if not exists payment_method text;

-- a call is either for the waiter or for the bill
alter table waiter_calls add column if not exists kind text not null default 'waiter';

-- the open bills of a branch: dine-in orders not paid yet
create index if not exists orders_open_table_bills
  on orders (merchant_id, branch_id, table_label)
  where paid_at is null and mode = 'dine_in';
create index if not exists orders_paid_by_idx on orders (paid_by);
