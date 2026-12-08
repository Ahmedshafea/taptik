-- Platform admins and two-step sign-in (December 2026).

-- A platform admin is "full" (everything) or "support" (helps shops: no money,
-- plans, settings or deleting).
alter table staff add column if not exists admin_role text not null default 'full';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'staff_admin_role_check') then
    alter table staff add constraint staff_admin_role_check check (admin_role in ('full', 'support'));
  end if;
end $$;

-- Two-step sign-in with an authenticator app (TOTP). The secret is kept while
-- setting up and switched on once a code from the app matches. Recovery codes
-- are stored hashed and each works once.
alter table users add column if not exists totp_secret text;
alter table users add column if not exists totp_enabled integer not null default 0;
alter table users add column if not exists totp_recovery text;

-- After the password is right, the code is asked on a second screen. This
-- short-lived ticket links the two steps without opening a session.
create table if not exists login_challenges (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  next_path text,
  attempts integer not null default 0,
  expires_at text not null,
  created_at text not null default public.iso_now()
);
create index if not exists login_challenges_expires_idx on login_challenges(expires_at);
alter table login_challenges enable row level security;
revoke all on login_challenges from anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'menuos_app') then
    grant select, insert, update, delete on login_challenges to menuos_app;
    if not exists (select 1 from pg_policies where tablename = 'login_challenges' and policyname = 'app_all') then
      create policy app_all on login_challenges for all to menuos_app using (true) with check (true);
    end if;
  end if;
end $$;
