-- Running shops from the admin console (December 2026).

-- Payments recorded by hand: how the money came, a serial invoice number, the
-- months it paid for, a note, and who recorded it.
alter table payments add column if not exists method text;
alter table payments add column if not exists invoice_no integer;
alter table payments add column if not exists months integer;
alter table payments add column if not exists note text;
alter table payments add column if not exists recorded_by text;
create unique index if not exists payments_invoice_no_idx on payments(invoice_no) where invoice_no is not null;
-- payments already recorded by hand get numbers in the order they were made
with numbered as (
  select id, row_number() over (order by created_at, id) as n from payments where provider = 'manual' and invoice_no is null
)
update payments p set invoice_no = numbered.n + coalesce((select max(invoice_no) from payments), 0)
  from numbered where numbered.id = p.id;

-- Exceptions for one shop, on top of its plan: a price of its own, features
-- the plan doesn't have, and higher (or lower) limits. Plus an internal note
-- and archiving (hidden from the list, nothing deleted).
alter table subscriptions add column if not exists custom_price double precision;
alter table merchants add column if not exists extra_features text not null default '[]';
alter table merchants add column if not exists limit_overrides text not null default '{}';
alter table merchants add column if not exists admin_note text;
alter table merchants add column if not exists archived_at text;

-- What the platform admin did, when and why. merchant_id is plain text so the
-- record stays after a shop is deleted.
create table if not exists admin_audit (
  id text primary key,
  created_at text not null default public.iso_now(),
  admin_user_id text,
  admin_email text,
  merchant_id text,
  merchant_name text,
  action text not null,
  detail text,
  reason text
);
create index if not exists admin_audit_merchant_idx on admin_audit(merchant_id, created_at);
create index if not exists admin_audit_created_idx on admin_audit(created_at);
alter table admin_audit enable row level security;
revoke all on admin_audit from anon, authenticated;

-- Signing in as a shop's owner to help: the session remembers which admin opened it.
alter table sessions add column if not exists impersonated_by text;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on admin_audit to menuos_app;
    drop policy if exists app_all on admin_audit;
    create policy app_all on admin_audit for all to menuos_app using (true) with check (true);
  end if;
end $$;
