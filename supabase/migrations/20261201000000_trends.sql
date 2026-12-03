-- Trend Intelligence Engine: seasonal events, verified live trends and industry news,
-- plus per-brand region and cached personalised trend picks.

create table if not exists public.trends (
  id uuid primary key default gen_random_uuid(),
  -- Which ingestion source produced the row (calendar, google-trends, google-news, rss:<name>, …).
  source text not null,
  -- Stable id within the source, used to upsert without duplicates.
  external_id text not null,
  -- seasonal = curated calendar event; live = verified trending search/social topic; news = verified news headline.
  kind text not null check (kind in ('seasonal', 'live', 'news')),
  title text not null,
  summary text,
  category text,
  source_name text,
  source_url text,
  regions text[] not null default '{GLOBAL}',
  starts_on date,
  ends_on date,
  -- Industry keywords the trend suits; empty = broadly relevant.
  business_categories text[] not null default '{}',
  -- Source-agnostic base relevance 0..1 (personal relevance is computed per brand).
  relevance real not null default 0.5,
  -- True only when the row came from a real external source or the curated calendar.
  verified boolean not null default true,
  approximate boolean not null default false,
  -- Scope the row was fetched for (e.g. region or industry query); used for refresh throttling.
  scope text not null default 'global',
  meta jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source, external_id)
);

create index if not exists trends_window_idx on public.trends (kind, ends_on);
create index if not exists trends_scope_idx on public.trends (source, scope, fetched_at desc);

-- When each source/scope was last ingested (throttles refreshes, records errors).
create table if not exists public.trend_ingestions (
  source text not null,
  scope text not null,
  fetched_at timestamptz not null default now(),
  status text not null default 'ok',
  items int not null default 0,
  error text,
  primary key (source, scope)
);

alter table public.trends enable row level security;
alter table public.trend_ingestions enable row level security;

-- Trends are public, non-personal data: anyone may read; only the service role writes.
drop policy if exists "trends: public read" on public.trends;
create policy "trends: public read" on public.trends for select to anon, authenticated using (true);

alter table public.brands add column if not exists region text;
alter table public.brands add column if not exists trend_picks jsonb;
alter table public.brands add column if not exists trend_picks_at timestamptz;
-- Titles + hooks of ideas suggested before, so new suggestions don't repeat them.
alter table public.brands add column if not exists idea_history jsonb not null default '[]'::jsonb;
