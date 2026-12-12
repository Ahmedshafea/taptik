-- Who an order offer is for. Decided by the guest's phone number when ordering.
--   all          everyone (as before)
--   first_order  a number that never had an order served here
--   lapsed       had orders, but none in the last audience_days days
--   spent        spent audience_amount or more here in total
--   members      has a loyalty card here
alter table order_offers add column if not exists audience text not null default 'all';
alter table order_offers add column if not exists audience_days integer;
alter table order_offers add column if not exists audience_amount numeric(12,2);
do $$ begin
  alter table order_offers add constraint order_offers_audience_check
    check (audience in ('all', 'first_order', 'lapsed', 'spent', 'members'));
exception when duplicate_object then null; end $$;
