create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

create table public.shows (
  id uuid primary key default gen_random_uuid(),
  tmdb_id integer unique,
  tvdb_id integer unique,
  imdb_id text,
  title text not null,
  original_title text,
  summary text,
  poster_url text,
  backdrop_url text,
  tmdb_status text,
  genres text[] not null default '{}',
  watch_providers jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.shows(id) on delete cascade,
  number integer not null,
  title text not null,
  unique(show_id, number)
);

create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  show_id uuid not null references public.shows(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  season_number integer not null,
  episode_number integer not null,
  title text not null,
  summary text,
  air_date date,
  runtime integer,
  special boolean not null default false,
  tmdb_id integer,
  tvdb_id integer,
  unique(show_id, season_number, episode_number)
);

create table public.user_shows (
  user_id uuid not null references auth.users(id) on delete cascade,
  show_id uuid not null references public.shows(id) on delete cascade,
  manual_status text check (manual_status in ('', 'À voir', 'En pause', 'Abandonnée')) default '',
  favorite boolean not null default false,
  personal_comment text not null default '',
  custom_poster_url text,
  created_at timestamptz not null default now(),
  primary key (user_id, show_id)
);

create table public.episode_watches (
  user_id uuid not null references auth.users(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  watched boolean not null default true,
  watched_at timestamptz,
  rating integer check (rating between 1 and 10),
  updated_at timestamptz not null default now(),
  primary key (user_id, episode_id)
);

create table public.user_library_shows (
  user_id uuid not null references auth.users(id) on delete cascade,
  show_id text not null,
  show_data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, show_id)
);

alter table public.profiles enable row level security;
alter table public.shows enable row level security;
alter table public.seasons enable row level security;
alter table public.episodes enable row level security;
alter table public.user_shows enable row level security;
alter table public.episode_watches enable row level security;
alter table public.user_library_shows enable row level security;

create policy "Profiles are self readable" on public.profiles
  for select using (auth.uid() = id);

create policy "Profiles are self writable" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "Shows are readable" on public.shows
  for select using (true);

create policy "Seasons are readable" on public.seasons
  for select using (true);

create policy "Episodes are readable" on public.episodes
  for select using (true);

create policy "User shows are private" on public.user_shows
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Episode watches are private" on public.episode_watches
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "User library shows are private" on public.user_library_shows
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
