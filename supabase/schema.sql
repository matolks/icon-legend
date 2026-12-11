-- Icon Legend's whole database, in one file. Paste it into the Supabase SQL editor and run it.
--
-- Safe to run again, and safe on a database set up from the older icons.sql, limits.sql,
-- delete.sql and libraries.sql files: it only adds what's missing and replaces policies,
-- limits and triggers with the same or roomier ones. It never deletes or rewrites a row.
-- Icons already saved keep their data and join the "default" library, the app's "My icons".
--
-- Policies are open to the publishable (anon) key: anyone holding it can read, save and
-- delete. Fine while the app runs on your machine; add sign-in and an owner column on both
-- tables before hosting it for other people. Every write counts towards one per-minute limit,
-- so a leaked key can't flood or wipe the tables in one go.

/* ---------- Icons ---------- */

create table if not exists public.icons (
  id text primary key,
  name text not null,
  source_size integer not null,
  svgs jsonb not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.icons enable row level security;
grant select, insert, update, delete on public.icons to anon, authenticated;

drop policy if exists "icons_select" on public.icons;
create policy "icons_select" on public.icons for select to anon, authenticated using (true);
drop policy if exists "icons_insert" on public.icons;
create policy "icons_insert" on public.icons for insert to anon, authenticated with check (true);
drop policy if exists "icons_update" on public.icons;
create policy "icons_update" on public.icons for update to anon, authenticated using (true) with check (true);
drop policy if exists "icons_delete" on public.icons;
create policy "icons_delete" on public.icons for delete to anon, authenticated using (true);

-- Worst case storage: 1,500 rows x 300 KB = 450 MB, which fits the free tier's 500 MB.
-- Rows allow 150 KB each of svgs and data, room for about eight sizes of a busy icon.
alter table public.icons drop constraint if exists icons_id_length;
alter table public.icons add constraint icons_id_length check (char_length(id) <= 64);
alter table public.icons drop constraint if exists icons_name_length;
alter table public.icons add constraint icons_name_length check (char_length(name) <= 200);
alter table public.icons drop constraint if exists icons_svgs_size;
alter table public.icons add constraint icons_svgs_size check (octet_length(svgs::text) <= 150000);
alter table public.icons drop constraint if exists icons_data_size;
alter table public.icons add constraint icons_data_size check (octet_length(data::text) <= 150000);

/* ---------- Libraries ---------- */

-- `style` holds the library's sizes, strokes and preview themes; `tag_colors` its tag colours.
create table if not exists public.libraries (
  id text primary key,
  name text not null,
  style jsonb not null default '{}'::jsonb,
  tag_colors jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.libraries drop constraint if exists libraries_id_length;
alter table public.libraries add constraint libraries_id_length check (char_length(id) <= 64);
alter table public.libraries drop constraint if exists libraries_name_length;
alter table public.libraries add constraint libraries_name_length check (char_length(name) <= 200);
-- About 1 KB per theme, so this leaves room for dozens.
alter table public.libraries drop constraint if exists libraries_json_size;
alter table public.libraries add constraint libraries_json_size check (octet_length(style::text) + octet_length(tag_colors::text) <= 40000);

alter table public.libraries enable row level security;
grant select, insert, update, delete on public.libraries to anon, authenticated;

drop policy if exists "libraries_select" on public.libraries;
create policy "libraries_select" on public.libraries for select to anon, authenticated using (true);
drop policy if exists "libraries_insert" on public.libraries;
create policy "libraries_insert" on public.libraries for insert to anon, authenticated with check (true);
drop policy if exists "libraries_update" on public.libraries;
create policy "libraries_update" on public.libraries for update to anon, authenticated using (true) with check (true);
-- "My icons" stays; any other library can go once its icons have.
drop policy if exists "libraries_delete" on public.libraries;
create policy "libraries_delete" on public.libraries for delete to anon, authenticated using (id <> 'default');

insert into public.libraries (id, name) values ('default', 'My icons') on conflict (id) do nothing;

-- Every icon belongs to a library. Rows saved before libraries existed get "default".
alter table public.icons add column if not exists library_id text not null default 'default';
-- No cascade: deleting a library that still holds icons fails, so nothing goes by accident.
-- The app deletes the icons first, after you confirm.
alter table public.icons drop constraint if exists icons_library_fk;
alter table public.icons add constraint icons_library_fk foreign key (library_id) references public.libraries (id) on update cascade on delete no action;
create index if not exists icons_library_id on public.icons (library_id);

/* ---------- Limits ---------- */

-- The private schema is not exposed by Supabase's API, so the counter can't be reset from outside.
create schema if not exists private;

create table if not exists private.icon_write_window (
  window_start timestamptz primary key,
  writes integer not null default 0
);
alter table private.icon_write_window enable row level security;

-- One counter for every save and delete, on both tables. Raises past 300 a minute.
create or replace function private.count_write()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_writes_per_minute constant integer := 300;
  this_window timestamptz := date_trunc('minute', now());
  used integer;
begin
  insert into private.icon_write_window as w (window_start, writes)
  values (this_window, 1)
  on conflict (window_start) do update set writes = w.writes + 1
  returning writes into used;

  if used > max_writes_per_minute then
    raise exception 'Too many changes right now. Try again in a minute.';
  end if;

  delete from private.icon_write_window where window_start < this_window - interval '1 hour';
end;
$$;

create or replace function private.limit_icon_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_icons constant integer := 1500;
begin
  if tg_op = 'DELETE' then
    perform private.count_write();
    return old;
  end if;
  -- A re-save fires the insert trigger and then the update trigger. Count it only on the update.
  if tg_op = 'INSERT' and exists (select 1 from public.icons where id = new.id) then
    return new;
  end if;
  perform private.count_write();
  if tg_op = 'INSERT' and (select count(*) from public.icons) >= max_icons then
    raise exception 'The icon database is full (% icons).', max_icons;
  end if;
  return new;
end;
$$;

create or replace function private.limit_library_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_libraries constant integer := 50;
begin
  if tg_op = 'DELETE' then
    perform private.count_write();
    return old;
  end if;
  if tg_op = 'INSERT' and exists (select 1 from public.libraries where id = new.id) then
    return new;
  end if;
  perform private.count_write();
  if tg_op = 'INSERT' and (select count(*) from public.libraries) >= max_libraries then
    raise exception 'There are already % libraries.', max_libraries;
  end if;
  return new;
end;
$$;

revoke all on function private.count_write() from public, anon, authenticated;
revoke all on function private.limit_icon_writes() from public, anon, authenticated;
revoke all on function private.limit_library_writes() from public, anon, authenticated;

-- The older files had a separate delete trigger; this one covers it.
drop trigger if exists icons_limit_deletes on public.icons;
drop function if exists private.limit_icon_deletes();

drop trigger if exists icons_limit_writes on public.icons;
create trigger icons_limit_writes
  before insert or update or delete on public.icons
  for each row execute function private.limit_icon_writes();

drop trigger if exists libraries_limit_writes on public.libraries;
create trigger libraries_limit_writes
  before insert or update or delete on public.libraries
  for each row execute function private.limit_library_writes();
