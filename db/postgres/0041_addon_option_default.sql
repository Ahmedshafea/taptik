-- A choice that starts ticked when the guest opens the item (say "medium" in a size group).
alter table addon_options add column if not exists is_default integer not null default 0;
