-- No free trial for now (December 2026). A new shop is 'pending': the owner
-- can set up the menu, but nothing opens to guests until the platform admin
-- records a payment and activates a plan. Shops still on a trial wait for
-- activation the same way; their data is untouched.
alter table subscriptions drop constraint if exists subscriptions_status_check;
alter table subscriptions add constraint subscriptions_status_check
  check (status in ('pending','trialing','active','past_due','canceled'));

update subscriptions
   set status = 'pending', trial_ends_at = null, current_period_end = null,
       price_per_month = 0, renewal_notice_for = null, updated_at = to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 where status = 'trialing';
