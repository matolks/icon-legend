-- Run once in the Supabase SQL editor, after icons.sql and limits.sql, to let the app delete
-- icons from the database. Safe to run again.
--
-- Without this the app's key can add and update icons but never remove them. With it, anyone
-- holding the publishable key can delete icons too. That's fine while the app runs only on
-- your machine; add auth before hosting it publicly. Deletes share the same per-minute limit
-- as saves, so a leaked key can't wipe the table in one go.

grant delete on public.icons to anon, authenticated;

drop policy if exists "icons_delete" on public.icons;
create policy "icons_delete" on public.icons for delete to anon, authenticated using (true);

create or replace function private.limit_icon_deletes()
returns trigger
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
  return old;
end;
$$;

revoke all on function private.limit_icon_deletes() from public, anon, authenticated;

drop trigger if exists icons_limit_deletes on public.icons;
create trigger icons_limit_deletes
  before delete on public.icons
  for each row execute function private.limit_icon_deletes();
