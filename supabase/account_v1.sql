create table if not exists public.user_library_shows (
  user_id uuid not null references auth.users(id) on delete cascade,
  show_id text not null,
  show_data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, show_id)
);

alter table public.user_library_shows enable row level security;

drop policy if exists "User library shows are private" on public.user_library_shows;

create policy "User library shows are private" on public.user_library_shows
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
