-- The app talks to Postgres directly as the database owner and never through
-- Supabase's Data API (PostgREST). Turning on row level security with no
-- policies means the public anon/authenticated API roles can read or write
-- nothing, so knowing the project URL and anon key exposes no data.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on function public.iso_now() from anon, authenticated, public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
