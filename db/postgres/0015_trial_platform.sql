-- The free trial goes back to one platform-wide setting, with a per-plan override (December 2026).
-- 0012 moved the trial from a single platform setting into each plan; this puts the
-- system-wide switch back and keeps the plan value as an override, so the admin can
-- run one trial for the whole platform without touching every plan.
--
--   blank (null)  the plan follows the platform setting
--   0             no trial on this plan, even while the platform trial is on
--   n             n days on this plan
--
-- Existing 0s were the old way of saying "the trial is off" for the whole platform, not a
-- per-plan decision, so they become blank: behaviour does not change on deploy (the platform
-- setting starts off) and nothing is silently given a trial nobody asked for.
alter table plans alter column trial_days drop default;
alter table plans alter column trial_days drop not null;
update plans set trial_days = null;

insert into platform_settings (key, label, value, is_secret, updated_by, updated_at)
values ('trial_enabled', 'Free trial for new shops (1 on, 0 off)', '0', 0, null, public.iso_now())
on conflict (key) do nothing;
insert into platform_settings (key, label, value, is_secret, updated_by, updated_at)
values ('trial_days', 'Free trial days for new shops', '7', 0, null, public.iso_now())
on conflict (key) do nothing;
