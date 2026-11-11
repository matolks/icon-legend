-- Run once in the Supabase SQL editor. Safe to run again.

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

grant select, insert, update on public.icons to anon, authenticated;

drop policy if exists "icons_select" on public.icons;
create policy "icons_select" on public.icons for select to anon, authenticated using (true);

drop policy if exists "icons_insert" on public.icons;
create policy "icons_insert" on public.icons for insert to anon, authenticated with check (true);

drop policy if exists "icons_update" on public.icons;
create policy "icons_update" on public.icons for update to anon, authenticated using (true) with check (true);
