-- Table bookings (December 2026).
--
-- A guest books a table from the branch's public menu (/m/<slug>/book, the page
-- behind the table QR code) and the shop works the request from its dashboard.
-- A booking holds seats for its turn: slot length, turn, capacity and party
-- limit come from the shop's own settings, and a slot where the party does not
-- fit is never offered.
--
--   pending    waiting for the shop to confirm (manual confirmation only)
--   confirmed  the table is held for the guest
--   seated     the party arrived
--   cancelled  the guest or the shop cancelled it
--   no_show    the guest never turned up
--
-- booking_date is the shop's own calendar day ('YYYY-MM-DD') and booking_time
-- its wall clock ('HH:MM'), so a booking never drifts when the server runs in
-- UTC. token is what the guest's confirmation link carries; reference is the
-- short code the guest reads out and the shop searches by.
create table if not exists bookings (
  id             text primary key,
  merchant_id    text not null references merchants(id) on delete cascade,
  branch_id      text not null references branches(id) on delete cascade,
  reference      text not null,
  token          text not null,
  booking_date   text not null,
  booking_time   text not null,
  party_size     integer not null,
  duration_min   integer not null default 90,
  customer_name  text not null,
  customer_phone text not null,
  note           text,
  status         text not null default 'pending',
  table_label    text,
  source         text not null default 'public',
  created_at     text not null,
  updated_at     text not null,
  status_at      text
);

-- the confirmation page is opened with the token, never by guessing a reference
create unique index if not exists bookings_token_idx on bookings(token);
-- a guest's short code is unique inside the shop that issued it
create unique index if not exists bookings_reference_idx on bookings(merchant_id, reference);
-- availability reads one branch's day, the dashboard reads one shop's day
create index if not exists bookings_slot_idx on bookings(branch_id, booking_date, booking_time);
create index if not exists bookings_day_idx on bookings(merchant_id, booking_date);
-- the "how many bookings is this number making" check
create index if not exists bookings_phone_idx on bookings(merchant_id, customer_phone, booking_date);

alter table bookings enable row level security;
revoke all on bookings from anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on bookings to menuos_app;
    drop policy if exists app_all on bookings;
    create policy app_all on bookings for all to menuos_app using (true) with check (true);
  end if;
end $$;
