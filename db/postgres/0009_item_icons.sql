-- An item can have its own icon from the menu icon set (lib/menu-icons);
-- without one it shows its section's icon when it has no photo.
alter table menu_items add column if not exists icon text;
