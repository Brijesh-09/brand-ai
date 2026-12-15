-- Public share links for finished designs, and cookie-free funnel tracking.

-- A concept is public only while it has a share id. Clearing it turns the link off.
alter table public.concepts add column if not exists share_id text unique;
alter table public.concepts add column if not exists shared_at timestamptz;

-- One row per funnel step. No raw IP or user agent: `visitor` is a keyed hash that changes every day.
create table if not exists public.events (
  id bigint generated always as identity primary key,
  name text not null check (name in ('visit', 'share_view', 'scan', 'scan_done', 'post', 'post_done', 'download', 'share', 'signup')),
  visitor text not null,
  subject text,                       -- 'user:<uuid>' or 'guest:<id>' once the visitor has done something
  source text,                        -- where a visit came from (utm_source, ref or referring site)
  share_id text not null default '',  -- the shared design a view belongs to
  day date not null default ((now() at time zone 'utc')::date),
  created_at timestamptz not null default now()
);
create index if not exists events_created_idx on public.events (created_at desc);
create index if not exists events_visitor_idx on public.events (visitor, created_at);
create index if not exists events_subject_idx on public.events (subject);
-- Views count once per visitor per day; sign-ups once per account.
create unique index if not exists events_view_once on public.events (name, visitor, day, share_id) where name in ('visit', 'share_view');
create unique index if not exists events_signup_once on public.events (subject) where name = 'signup';

-- Server-only: RLS on with no policies, so browsers can neither read nor write.
alter table public.events enable row level security;
revoke all on table public.events from anon, authenticated;
grant select, insert, update, delete on table public.events to service_role;

-- Everything the owner's stats page shows, in one call.
create or replace function public.funnel_stats(p_days int default 30) returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with e as (
    select name, visitor, coalesce(subject, visitor) as person, subject, source, share_id, day, created_at
    from events
    where created_at > now() - make_interval(days => greatest(1, least(p_days, 365)))
  ),
  stages as (
    select name, count(distinct case when name in ('visit', 'share_view') then visitor else person end) as people, count(*) as total
    from e group by name
  ),
  returned as (
    select count(*) as people from (
      select subject from e
      where subject is not null and name in ('scan', 'post', 'download')
      group by subject having count(distinct day) > 1
    ) r
  ),
  -- First touch: how each visitor arrived that day.
  arrivals as (
    select distinct on (visitor) visitor, coalesce(nullif(source, ''), 'direct') as source
    from e where name in ('visit', 'share_view')
    order by visitor, created_at
  ),
  by_source as (
    select a.source,
      count(distinct a.visitor) as visitors,
      count(distinct e.visitor) filter (where e.name = 'scan') as scans,
      count(distinct e.visitor) filter (where e.name = 'post_done') as posts,
      count(distinct e.visitor) filter (where e.name = 'download') as downloads,
      count(distinct e.visitor) filter (where e.name = 'signup') as signups
    from arrivals a left join e using (visitor)
    group by a.source order by visitors desc limit 20
  ),
  by_share as (
    select v.share_id, count(distinct v.visitor) as views, count(distinct s.visitor) as scans
    from e v
    left join e s on s.visitor = v.visitor and s.name = 'scan' and s.created_at >= v.created_at
    where v.name = 'share_view'
    group by v.share_id
  )
  select jsonb_build_object(
    'stages', coalesce((select jsonb_object_agg(name, jsonb_build_object('people', people, 'total', total)) from stages), '{}'::jsonb),
    'returned', (select people from returned),
    'sources', coalesce((select jsonb_agg(to_jsonb(by_source)) from by_source), '[]'::jsonb),
    'shares', coalesce((select jsonb_object_agg(share_id, jsonb_build_object('views', views, 'scans', scans)) from by_share), '{}'::jsonb)
  );
$$;
revoke all on function public.funnel_stats(int) from public, anon, authenticated;
grant execute on function public.funnel_stats(int) to service_role;
