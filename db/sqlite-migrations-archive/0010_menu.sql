-- Digital menu: sections and items per merchant, and a public menu URL per branch.
-- No orders and no modifiers in this version.

alter table branches add column menu_slug text;

update branches
   set menu_slug = 'menu-' || substr(replace(id, '-', ''), 1, 8)
 where menu_slug is null or trim(menu_slug) = '';

create unique index if not exists branches_menu_slug_key on branches(menu_slug) where menu_slug is not null;

create table if not exists menu_sections (
  id          text primary key,
  merchant_id text not null references merchants(id) on delete cascade,
  name_ar     text not null,
  name_en     text,
  sort_order  integer not null default 0,
  is_active   integer not null default 1,
  created_at  text not null,
  updated_at  text not null
);

create index if not exists menu_sections_merchant_idx on menu_sections(merchant_id);

create table if not exists menu_items (
  id             text primary key,
  merchant_id    text not null references merchants(id) on delete cascade,
  section_id     text not null references menu_sections(id) on delete cascade,
  name_ar        text not null,
  name_en        text,
  description_ar text,
  description_en text,
  price          real not null default 0,
  image_url      text,
  is_available   integer not null default 1,
  sort_order     integer not null default 0,
  created_at     text not null,
  updated_at     text not null
);

create index if not exists menu_items_merchant_idx on menu_items(merchant_id);
create index if not exists menu_items_section_idx on menu_items(section_id);
