-- The branch address in English, shown on the menu when a guest reads it in English.
alter table branches add column if not exists address_en text;
