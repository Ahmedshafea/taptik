-- Whether a dine-in order came from the table's own signed QR (src/lib/table-link.ts).
-- Only such orders join each other: an order whose table was typed or picked by hand
-- never joins, and is never joined by, the order open at that table, so nobody can
-- read or add to another table's order by changing the table number in the address.
-- Orders before this count as not verified (none of them is joined any more).
alter table orders add column if not exists table_verified integer not null default 0;
