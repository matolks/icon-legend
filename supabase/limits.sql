-- Run once in the Supabase SQL editor, after icons.sql. Safe to run again.
-- These run inside Postgres, so they apply to anyone holding the key, even outside the app.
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

-- The private schema is not exposed by Supabase's API, so the counter can't be reset from outside.
create schema if not exists private;

create table if not exists private.icon_write_window (
  window_start timestamptz primary key,
  writes integer not null default 0
);
alter table private.icon_write_window enable row level security;

create or replace function private.limit_icon_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_writes_per_minute constant integer := 300;
  max_icons constant integer := 1500;
  this_window timestamptz := date_trunc('minute', now());
  used integer;
begin
  -- A re-save fires the insert trigger and then the update trigger. Count it only on the update.
  if tg_op = 'INSERT' and exists (select 1 from public.icons where id = new.id) then
    return new;
  end if;

  insert into private.icon_write_window as w (window_start, writes)
  values (this_window, 1)
  on conflict (window_start) do update set writes = w.writes + 1
  returning writes into used;

  if used > max_writes_per_minute then
    raise exception 'Too many saves right now. Try again in a minute.';
  end if;

  if tg_op = 'INSERT' and (select count(*) from public.icons) >= max_icons then
    raise exception 'The icon database is full (% icons).', max_icons;
  end if;

  delete from private.icon_write_window where window_start < this_window - interval '1 hour';
  return new;
end;
$$;

revoke all on function private.limit_icon_writes() from public, anon, authenticated;

drop trigger if exists icons_limit_writes on public.icons;
create trigger icons_limit_writes
  before insert or update on public.icons
  for each row execute function private.limit_icon_writes();
