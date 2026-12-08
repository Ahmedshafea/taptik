-- Guests rate their own order (1-5) from its tracking page once it is ready.
-- The public menu shows the average once a few ratings exist.
create table if not exists order_ratings (
  order_id    text primary key references orders(id) on delete cascade,
  merchant_id text not null references merchants(id) on delete cascade,
  rating      integer not null check (rating between 1 and 5),
  created_at  text not null default public.iso_now()
);
create index if not exists order_ratings_merchant_idx on order_ratings(merchant_id);
alter table order_ratings enable row level security;
revoke all on order_ratings from anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on order_ratings to menuos_app;
    drop policy if exists app_all on order_ratings;
    create policy app_all on order_ratings for all to menuos_app using (true) with check (true);
  end if;
end $$;
