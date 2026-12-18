-- Link — full database schema (Supabase / Postgres)
-- Run in: Supabase dashboard → SQL Editor → New query → paste → Run.
-- All access goes through the serverless API with the service-role key.
-- RLS is enabled with NO public policies, so the anon key cannot read or write tables directly.

create extension if not exists "pgcrypto";

create table if not exists public.parts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  part_name   text not null,
  vehicle     text not null,
  condition   text not null default 'Used' check (condition in ('New','Used','Refurbished')),
  price       numeric(10,2) not null default 0 check (price >= 0),
  area        text not null,
  contact     text not null,
  notes       text not null default '',
  photo_url   text,
  status      text not null default 'active' check (status in ('active','reserved','collected','removed')),
  created_at  timestamptz not null default now()
);

create table if not exists public.reservations (
  id          uuid primary key default gen_random_uuid(),
  part_id     uuid not null references public.parts(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  status      text not null default 'active' check (status in ('active','cancelled','collected')),
  created_at  timestamptz not null default now(),
  unique (part_id, user_id)
);

create table if not exists public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text not null,
  topic       text not null default '',
  message     text not null,
  ip          text,
  created_at  timestamptz not null default now()
);

create table if not exists public.newsletter_subscribers (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.site_events (
  id          bigint generated always as identity primary key,
  path        text not null,
  ip          text,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create index if not exists parts_status_idx      on public.parts (status);
create index if not exists parts_area_idx        on public.parts (area);
create index if not exists parts_user_idx        on public.parts (user_id);
create index if not exists parts_created_idx     on public.parts (created_at desc);
create index if not exists reservations_user_idx on public.reservations (user_id);
create index if not exists site_events_created   on public.site_events (created_at desc);

alter table public.parts                  enable row level security;
alter table public.reservations           enable row level security;
alter table public.contact_messages       enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.site_events            enable row level security;

-- No anon/authenticated policies on purpose: the browser never talks to these
-- tables directly. Only the API (service role, which bypasses RLS) does.
