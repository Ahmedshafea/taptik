-- Theme library + menu/cashier settings
alter table merchants add column theme text not null default 'olive';
alter table merchants add column app_settings text not null default '{}';
