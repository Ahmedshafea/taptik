-- Menu design per merchant: theme + brand colour, section icons, item badges,
-- prep time and calories. No ordering, no cart.

alter table merchants add column menu_theme text not null default 'dark';
alter table merchants add column brand_color text;

alter table menu_sections add column icon text;

alter table menu_items add column badge text;
alter table menu_items add column prep_minutes integer;
alter table menu_items add column calories integer;
