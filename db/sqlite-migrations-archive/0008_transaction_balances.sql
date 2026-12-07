-- The balance after each operation, stored with the transaction instead of read from the card later.
alter table transactions add column points_after integer;
alter table transactions add column stamps_after integer;

-- Backfill: replay each card's transactions in order from zero. Only written when the replay lands
-- exactly on the card's current balance, so a number that cannot be derived stays NULL (shown as —).
with ordered as (
  select t.id, t.card_id,
         sum(t.points) over (partition by t.card_id order by t.created_at, t.id
                             rows between unbounded preceding and current row) as points_after,
         sum(t.stamps) over (partition by t.card_id order by t.created_at, t.id
                             rows between unbounded preceding and current row) as stamps_after
  from transactions t
)
update transactions
   set points_after = (select o.points_after from ordered o where o.id = transactions.id),
       stamps_after = (select o.stamps_after from ordered o where o.id = transactions.id)
 where exists (
   select 1 from cards c join ordered o on o.card_id = c.id
    where c.id = transactions.card_id
      and o.id = (select t2.id from transactions t2 where t2.card_id = c.id
                  order by t2.created_at desc, t2.id desc limit 1)
      and o.points_after = c.points and o.stamps_after = c.stamps
 );
