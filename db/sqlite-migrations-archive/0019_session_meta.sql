-- Enough detail to list a user's own sessions and revoke the ones they do not recognise.
alter table sessions add column user_agent text;
alter table sessions add column ip text;
alter table sessions add column last_seen_at text;
