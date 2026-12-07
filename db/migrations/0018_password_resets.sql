create table if not exists password_resets (
  id         text primary key,
  user_id    text not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at text not null,
  used_at    text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create index if not exists password_resets_user_idx on password_resets(user_id);
