-- Program slugs are stored raw (decoded) and are always present: they are what /join/<slug> needs.
-- Backfill anything empty first, then make an empty slug impossible.

update programs
   set slug = 'program-' || substr(replace(id, '-', ''), 1, 8)
 where slug is null or trim(slug) = '';

create unique index if not exists programs_slug_key on programs(slug) where slug is not null;

create trigger if not exists programs_slug_required_insert
before insert on programs
when new.slug is null or trim(new.slug) = ''
begin
  select raise(abort, 'program_slug_required');
end;

create trigger if not exists programs_slug_required_update
before update of slug on programs
when new.slug is null or trim(new.slug) = ''
begin
  select raise(abort, 'program_slug_required');
end;
