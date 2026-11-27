-- Brand-aware Instagram content creator: initial schema
-- Run in the Supabase SQL editor (or `supabase db push`).
--
-- Access model:
--   * All writes happen server-side with the secret (service role) key, which bypasses RLS.
--   * Guests never talk to the database directly. Their rows are keyed by a signed guest id.
--   * Authenticated users may read their own rows (and update their own brand) through RLS.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Brands (one active brand per user = most recently updated row)
-- ---------------------------------------------------------------------------
create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  guest_id text,
  website_url text,
  source text not null default 'scan' check (source in ('scan', 'manual')),
  status text not null default 'scanning' check (status in ('scanning', 'ready', 'failed')),
  approved boolean not null default false,
  profile jsonb,               -- structured BrandProfile
  assets jsonb,                -- extracted visual assets (logo, images, color/font candidates)
  ideas jsonb,                 -- latest five content ideas
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint brands_owner check (user_id is not null or guest_id is not null)
);
create index if not exists brands_user_idx on public.brands (user_id, updated_at desc);
create index if not exists brands_guest_idx on public.brands (guest_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- Background jobs (scan, ideas, generation, regeneration)
-- ---------------------------------------------------------------------------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('scan', 'generate', 'regenerate')),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed')),
  user_id uuid references auth.users (id) on delete cascade,
  guest_id text,
  brand_id uuid references public.brands (id) on delete cascade,
  generation_id uuid,
  steps jsonb not null default '[]'::jsonb,   -- [{key,label,status}]
  error text,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_user_idx on public.jobs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Generations (one request) and concepts (three per request)
-- ---------------------------------------------------------------------------
create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  guest_id text,
  brand_id uuid not null references public.brands (id) on delete cascade,
  format text not null check (format in ('single', 'carousel')),
  topic text not null,
  idea jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'partial', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists generations_user_idx on public.generations (user_id, created_at desc);
create index if not exists generations_guest_idx on public.generations (guest_id, created_at desc);

alter table public.jobs
  drop constraint if exists jobs_generation_fk,
  add constraint jobs_generation_fk foreign key (generation_id) references public.generations (id) on delete cascade;

create table if not exists public.concepts (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null references public.generations (id) on delete cascade,
  position int not null,
  status text not null default 'queued' check (status in ('queued', 'directing', 'imaging', 'rendering', 'succeeded', 'failed')),
  direction jsonb,       -- creative direction + copy
  caption text,
  hashtags text[] not null default '{}',
  slides jsonb not null default '[]'::jsonb,   -- [{path,width,height}]
  validation jsonb,
  error text,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (generation_id, position)
);

-- ---------------------------------------------------------------------------
-- Usage ledger (server-side limit enforcement)
-- ---------------------------------------------------------------------------
create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  subject text not null,            -- 'user:<uuid>' or 'guest:<id>'
  user_id uuid references auth.users (id) on delete cascade,
  ip_hash text,
  kind text not null check (kind in ('scan', 'ideas', 'post', 'regenerate')),
  units int not null default 1,
  ref_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists usage_subject_idx on public.usage_events (subject, kind, created_at desc);
create index if not exists usage_ip_idx on public.usage_events (ip_hash, kind, created_at desc);

-- Atomically reserve usage. Returns the new usage event id, or null when a limit would be exceeded.
--   p_subject_limit: max units for this subject within p_window (null = unlimited)
--   p_ip_limit:      max units for this ip hash within p_ip_window across all guests (null = unlimited)
create or replace function public.reserve_usage(
  p_subject text,
  p_user_id uuid,
  p_ip_hash text,
  p_kind text,
  p_units int,
  p_subject_limit int,
  p_ip_limit int,
  p_window interval,
  p_ip_window interval default interval '1 day',
  p_ref_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  used_subject int;
  used_ip int;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('usage:' || p_subject));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtext('usage-ip:' || p_ip_hash));
  end if;

  if p_subject_limit is not null then
    select coalesce(sum(units), 0) into used_subject
    from usage_events
    where subject = p_subject and kind = p_kind and created_at > now() - p_window;
    if used_subject + p_units > p_subject_limit then
      return null;
    end if;
  end if;

  if p_ip_limit is not null and p_ip_hash is not null then
    select coalesce(sum(units), 0) into used_ip
    from usage_events
    where ip_hash = p_ip_hash and kind = p_kind and subject like 'guest:%' and created_at > now() - p_ip_window;
    if used_ip + p_units > p_ip_limit then
      return null;
    end if;
  end if;

  insert into usage_events (subject, user_id, ip_hash, kind, units, ref_id)
  values (p_subject, p_user_id, p_ip_hash, p_kind, p_units, p_ref_id)
  returning id into new_id;
  return new_id;
end;
$$;

revoke all on function public.reserve_usage from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists brands_touch on public.brands;
create trigger brands_touch before update on public.brands for each row execute function public.touch_updated_at();
drop trigger if exists jobs_touch on public.jobs;
create trigger jobs_touch before update on public.jobs for each row execute function public.touch_updated_at();
drop trigger if exists generations_touch on public.generations;
create trigger generations_touch before update on public.generations for each row execute function public.touch_updated_at();
drop trigger if exists concepts_touch on public.concepts;
create trigger concepts_touch before update on public.concepts for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.brands enable row level security;
alter table public.jobs enable row level security;
alter table public.generations enable row level security;
alter table public.concepts enable row level security;
alter table public.usage_events enable row level security;

drop policy if exists "brands: owner read" on public.brands;
create policy "brands: owner read" on public.brands
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "brands: owner update" on public.brands;
create policy "brands: owner update" on public.brands
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "jobs: owner read" on public.jobs;
create policy "jobs: owner read" on public.jobs
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "generations: owner read" on public.generations;
create policy "generations: owner read" on public.generations
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "concepts: owner read" on public.concepts;
create policy "concepts: owner read" on public.concepts
  for select to authenticated using (
    exists (
      select 1 from public.generations g
      where g.id = concepts.generation_id and g.user_id = (select auth.uid())
    )
  );

drop policy if exists "usage: owner read" on public.usage_events;
create policy "usage: owner read" on public.usage_events
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Storage: private bucket; files are served through short-lived signed URLs.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('creatives', 'creatives', false, 15728640, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
