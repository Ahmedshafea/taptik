-- Rate-limit counters shared by every server instance (they used to live in
-- one process's memory, which reset on each cold start on Vercel).
-- Times are epoch milliseconds.
create table if not exists rate_limits (
  key            text primary key,
  window_start   bigint not null,
  window_count   integer not null default 0,
  day_start      bigint not null,
  day_count      integer not null default 0,
  blocked_until  bigint not null default 0,
  failures       integer not null default 0,
  failure_start  bigint not null,
  updated_at     bigint not null
);
create index if not exists rate_limits_updated_idx on rate_limits(updated_at);
alter table rate_limits enable row level security;
revoke all on rate_limits from anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on rate_limits to menuos_app;
    drop policy if exists app_all on rate_limits;
    create policy app_all on rate_limits for all to menuos_app using (true) with check (true);
  end if;
end $$;
