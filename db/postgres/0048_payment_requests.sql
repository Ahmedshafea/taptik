-- Paying by hand without showing the platform's accounts to everyone (16 Dec 2026).
--
-- A shop asks to pay (plan, months, how), the platform sends that shop alone the
-- account to pay to, the shop pays and sends the transaction number, and a full
-- admin confirms: only then is the subscription extended (as an ordinary manual
-- payment, linked here by payment_id).
--
-- status: requested -> details_sent -> submitted -> paid | rejected; canceled by the shop.
create table if not exists payment_requests (
  id              text primary key,
  merchant_id     text not null references merchants(id) on delete cascade,
  ref_no          integer not null unique,
  plan_id         text not null,
  months          integer not null default 1,
  amount_cents    integer not null,
  currency        text not null,
  method          text not null,
  status          text not null default 'requested',
  requested_by    text,
  pay_details     text,
  details_sent_at text,
  details_by      text,
  payer_ref       text,
  payer_note      text,
  submitted_at    text,
  payment_id      text references payments(id) on delete set null,
  decided_by      text,
  decided_at      text,
  reject_reason   text,
  created_at      text not null,
  updated_at      text not null
);
create index if not exists payment_requests_merchant_idx on payment_requests(merchant_id, created_at desc);
create index if not exists payment_requests_open_idx on payment_requests(status, updated_at desc) where status in ('requested', 'details_sent', 'submitted');
create index if not exists payment_requests_payment_fk_idx on payment_requests(payment_id);
-- one open request per shop at a time
create unique index if not exists payment_requests_one_open on payment_requests(merchant_id) where status in ('requested', 'details_sent', 'submitted');

do $$
declare
  cond text := $c$(coalesce((select current_setting('app.merchant_id', true)), '') = '' or merchant_id = (select current_setting('app.merchant_id', true)))$c$;
begin
  execute 'alter table public.payment_requests enable row level security';
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.payment_requests from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on public.payment_requests from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    execute 'grant select, insert, update, delete on public.payment_requests to menuos_app';
    execute 'drop policy if exists app_all on public.payment_requests';
    execute format('create policy app_all on public.payment_requests for all to menuos_app using %s with check %s', cond, cond);
  end if;
end $$;
