-- Uploaded images live in the database: serverless hosts have no lasting disk.
create table if not exists media_files (
  name         text primary key,
  content_type text not null,
  bytes        bytea not null,
  created_at   text not null default public.iso_now()
);
