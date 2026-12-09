-- The guest's email, so the confirmation can be mailed, and what became of the send.
--
-- The address is nullable on purpose: rows written before this migration have
-- none, and a booking must never fail to save because the mail side is unhappy.
-- The booking form asks for it and the action requires it; the database only
-- keeps what it is given.

alter table bookings add column if not exists customer_email text;
alter table bookings add column if not exists email_sent_at text;
alter table bookings add column if not exists email_error text;

-- one address cannot be used to mail a shop's guests over and over
create index if not exists bookings_email_idx on bookings (merchant_id, customer_email, booking_date);

-- 0016 granted table-level rights on bookings to menuos_app, which covers the
-- new columns; nothing to grant again here.
