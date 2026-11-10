-- Run once in the Supabase SQL editor. Safe to run again.

create table if not exists public.icons (
  id text primary key,
  name text not null,
  source_size integer not null,
  svgs jsonb not null,   -- finished SVG text for each size, keyed by size
  data jsonb not null,   -- the editable icon, so it can be opened again later
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.icons enable row level security;

grant select, insert, update on public.icons to anon, authenticated;

-- The app has no login, so these let anyone holding the publishable key read and write.
-- That is fine while the app runs only on your machine. Add auth before hosting it publicly.
-- There is deliberately no delete policy, so the app's key cannot remove icons.
drop policy if exists "icons_select" on public.icons;
create policy "icons_select" on public.icons for select to anon, authenticated using (true);

drop policy if exists "icons_insert" on public.icons;
create policy "icons_insert" on public.icons for insert to anon, authenticated with check (true);

drop policy if exists "icons_update" on public.icons;
create policy "icons_update" on public.icons for update to anon, authenticated using (true) with check (true);
