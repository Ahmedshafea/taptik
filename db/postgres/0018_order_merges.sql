-- A guest who orders again while their order is still waiting to be started gets the
-- items added to that order instead of opening a second one.
-- device_id: the browser the order came from (kept only for this match, not shown).
-- items_added_at: when items were last added to an order that already existed, so the
-- restaurant's board can say the order was updated.
-- order_items.added_later: which lines arrived after the first send.
alter table orders add column if not exists device_id text;
alter table orders add column if not exists items_added_at text;
alter table order_items add column if not exists added_later integer not null default 0;

-- looking a guest's open order up by the device or the table is a per-branch read
create index if not exists orders_guest_open_idx
  on orders (merchant_id, branch_id, status, device_id);
