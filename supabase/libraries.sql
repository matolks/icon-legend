-- Run once in the Supabase SQL editor, after icons.sql and limits.sql, to save more than one
-- library. Safe to run again. Changes no existing icon: every row already saved joins the
-- "default" library, which is the app's "My icons".
--
-- Same open policies as icons.sql: fine while the app runs only on your machine. Add sign-in
-- and an owner column on both tables before hosting it for other people.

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
alter table public.libraries drop constraint if exists libraries_json_size;
alter table public.libraries add constraint libraries_json_size check (octet_length(style::text) + octet_length(tag_colors::text) <= 40000);

alter table public.libraries enable row level security;
grant select, insert, update on public.libraries to anon, authenticated;

drop policy if exists "libraries_select" on public.libraries;
create policy "libraries_select" on public.libraries for select to anon, authenticated using (true);
drop policy if exists "libraries_insert" on public.libraries;
create policy "libraries_insert" on public.libraries for insert to anon, authenticated with check (true);
drop policy if exists "libraries_update" on public.libraries;
create policy "libraries_update" on public.libraries for update to anon, authenticated using (true) with check (true);

insert into public.libraries (id, name) values ('default', 'My icons') on conflict (id) do nothing;

alter table public.icons add column if not exists library_id text not null default 'default';
alter table public.icons drop constraint if exists icons_library_fk;
alter table public.icons add constraint icons_library_fk foreign key (library_id) references public.libraries (id) on update cascade;
create index if not exists icons_library_id on public.icons (library_id);

-- Library writes share the icons' per-minute limit, and there can't be more than 50.
create or replace function private.limit_library_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_writes_per_minute constant integer := 300;
  max_libraries constant integer := 50;
  this_window timestamptz := date_trunc('minute', now());
  used integer;
begin
  if tg_op = 'INSERT' and exists (select 1 from public.libraries where id = new.id) then
    return new;
  end if;

  insert into private.icon_write_window as w (window_start, writes)
  values (this_window, 1)
  on conflict (window_start) do update set writes = w.writes + 1
  returning writes into used;

  if used > max_writes_per_minute then
    raise exception 'Too many saves right now. Try again in a minute.';
  end if;

  if tg_op = 'INSERT' and (select count(*) from public.libraries) >= max_libraries then
    raise exception 'There are already % libraries.', max_libraries;
  end if;
  return new;
end;
$$;

revoke all on function private.limit_library_writes() from public, anon, authenticated;

drop trigger if exists libraries_limit_writes on public.libraries;
create trigger libraries_limit_writes
  before insert or update on public.libraries
  for each row execute function private.limit_library_writes();
