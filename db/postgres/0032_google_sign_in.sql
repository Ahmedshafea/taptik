-- Sign in with Google: the account's Google id (the token's `sub`), kept so the
-- link holds even if the person later changes the address on either side.
-- One Google account opens one account here.
alter table users add column if not exists google_sub text;
create unique index if not exists users_google_sub_idx on users (google_sub) where google_sub is not null;
