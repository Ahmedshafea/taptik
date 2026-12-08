-- The deployed app connects as a dedicated login role (menuos_app) instead of the
-- database owner. Create that role once by hand with a strong password:
--   create role menuos_app login password '...';
-- This file grants it table access and one allow-all policy per table, so RLS still
-- blocks Supabase's public API roles (anon, authenticated) while the app works.
-- It does nothing where the role does not exist (local development).
do $$
declare t record;
begin
  if not exists (select 1 from pg_roles where rolname = 'menuos_app') then
    return;
  end if;
  grant usage on schema public to menuos_app;
  grant select, insert, update, delete on all tables in schema public to menuos_app;
  grant usage, select on all sequences in schema public to menuos_app;
  grant execute on function public.iso_now() to menuos_app;
  alter default privileges in schema public grant select, insert, update, delete on tables to menuos_app;
  alter default privileges in schema public grant usage, select on sequences to menuos_app;
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop policy if exists app_all on public.%I', t.tablename);
    execute format('create policy app_all on public.%I for all to menuos_app using (true) with check (true)', t.tablename);
  end loop;
end $$;
