-- A mid-month upgrade is paid as its own payment: only the difference for the days left.
alter table payments drop constraint if exists payments_kind_check;
alter table payments add constraint payments_kind_check
  check (kind in ('checkout','renewal_link','renewal_card','upgrade'));
