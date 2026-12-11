-- The add-ons library: a group of add-ons made once (say "sandwich extras":
-- tahini +5, salad +10) and linked to several items or to whole sections, instead
-- of being repeated on each item. Groups made on one item keep working as before.
create table if not exists addon_groups (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  name_ar     text not null,
  name_en     text,
  -- how many the guest picks: min 0 = optional; max null = no limit
  min_pick    integer not null default 0,
  max_pick    integer,
  sort_order  integer not null default 0,
  created_at  text not null,
  updated_at  text not null
);

create table if not exists addon_options (
  id           text primary key,
  merchant_id  text not null references merchants(id) on delete cascade,
  group_id     text not null references addon_groups(id) on delete cascade,
  name_ar      text not null,
  name_en      text,
  price_delta  numeric(12,2) not null default 0,
  -- a single add-on that ran out, without deleting it
  is_available integer not null default 1,
  sort_order   integer not null default 0
);

-- a group is linked to an item or to a section (every item in it)
create table if not exists addon_links (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  group_id    text not null references addon_groups(id) on delete cascade,
  item_id     text references menu_items(id) on delete cascade,
  section_id  text references menu_sections(id) on delete cascade,
  check ((item_id is null) <> (section_id is null))
);

create index if not exists addon_groups_merchant_idx on addon_groups(merchant_id);
create index if not exists addon_options_group_idx on addon_options(group_id);
create index if not exists addon_options_merchant_idx on addon_options(merchant_id);
create index if not exists addon_links_merchant_idx on addon_links(merchant_id);
create index if not exists addon_links_group_idx on addon_links(group_id);
create unique index if not exists addon_links_item_uq on addon_links(group_id, item_id) where item_id is not null;
create unique index if not exists addon_links_section_uq on addon_links(group_id, section_id) where section_id is not null;
create index if not exists addon_links_item_idx on addon_links(item_id);
create index if not exists addon_links_section_idx on addon_links(section_id);

do $$
declare
  t text;
  cond text := $c$(coalesce(current_setting('app.merchant_id', true), '') = '' or merchant_id = current_setting('app.merchant_id', true))$c$;
begin
  foreach t in array array['addon_groups', 'addon_options', 'addon_links'] loop
    execute format('alter table public.%I enable row level security', t);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on public.%I from anon', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on public.%I from authenticated', t);
    end if;
    if exists (select 1 from pg_roles where rolname = 'menuos_app') then
      execute format('grant select, insert, update, delete on public.%I to menuos_app', t);
      execute format('drop policy if exists app_all on public.%I', t);
      execute format('create policy app_all on public.%I for all to menuos_app using %s with check %s', t, cond, cond);
    end if;
  end loop;
end $$;
