-- Run this entire file in Supabase SQL Editor.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.movies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  poster_url text,
  watch_url text,
  trailer_url text,
  release_year integer,
  genres text[] not null default '{}',
  type text not null default 'movie' check (type in ('movie','series')),
  status text not null default 'draft' check (status in ('draft','published')),
  source text not null default 'manual',
  source_identifier text unique,
  rights_review text not null default 'manual_check',
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.movies enable row level security;

-- Public users can only read published titles.
create policy "Public can read published movies"
on public.movies for select
using (status = 'published');

-- Users can read their own profile; role changes should be performed by trusted admin only.
create policy "Users can read own profile"
on public.profiles for select
using (auth.uid() = id);

-- No public insert/update/delete policies are created. Server admin operations use service role.

-- After creating your account in Supabase Authentication > Users, grant it admin:
-- Replace the UUID with the user ID from Authentication > Users.
-- insert into public.profiles (id, role) values ('YOUR-AUTH-USER-UUID', 'admin')
-- on conflict (id) do update set role = 'admin';

-- Add profile row for newly registered users manually or create an auth trigger if you enable public signups.
