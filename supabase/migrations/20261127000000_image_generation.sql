-- Image generation: provider-agnostic usage tracking and rate limiting.
-- Run after 20261125000000_init.sql.

-- Allow 'image' entries in the usage ledger.
alter table public.usage_events drop constraint if exists usage_events_kind_check;
alter table public.usage_events
  add constraint usage_events_kind_check check (kind in ('scan', 'ideas', 'post', 'regenerate', 'image'));

-- One row per provider call: what was generated, by whom, with which provider, and how it went.
create table if not exists public.generated_images (
  id uuid primary key default gen_random_uuid(),
  subject text not null,                 -- 'user:<uuid>' | 'guest:<id>'
  user_id uuid references auth.users (id) on delete cascade,
  usage_event_id uuid references public.usage_events (id) on delete set null,
  provider text not null,
  model text not null,
  prompt text not null,
  width int,
  height int,
  bytes int,
  mime text,
  storage_path text,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  error_code text,
  error text,
  duration_ms int,
  created_at timestamptz not null default now()
);
create index if not exists generated_images_subject_idx on public.generated_images (subject, created_at desc);
create index if not exists generated_images_created_idx on public.generated_images (created_at desc);

alter table public.generated_images enable row level security;
drop policy if exists "generated_images: owner read" on public.generated_images;
create policy "generated_images: owner read" on public.generated_images
  for select to authenticated using ((select auth.uid()) = user_id);

-- Atomically reserve image quota. Returns the usage event id, or a reason string prefixed
-- with 'limit:' when a limit would be exceeded.
--   per-subject burst limit within 1 minute, per-subject daily limit, and an app-wide daily cap.
create or replace function public.reserve_image_quota(
  p_subject text,
  p_user_id uuid,
  p_units int,
  p_per_minute int,
  p_per_day int,
  p_global_per_day int,
  p_ref_id uuid default null
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  used_minute int;
  used_day int;
  used_global int;
  new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('image-global'));
  perform pg_advisory_xact_lock(hashtext('image:' || p_subject));

  if p_per_minute is not null and p_per_minute > 0 then
    select coalesce(sum(units), 0) into used_minute from usage_events
    where subject = p_subject and kind = 'image' and created_at > now() - interval '1 minute';
    if used_minute + p_units > p_per_minute then return 'limit:minute'; end if;
  end if;

  if p_per_day is not null and p_per_day > 0 then
    select coalesce(sum(units), 0) into used_day from usage_events
    where subject = p_subject and kind = 'image' and created_at > now() - interval '1 day';
    if used_day + p_units > p_per_day then return 'limit:day'; end if;
  end if;

  if p_global_per_day is not null and p_global_per_day > 0 then
    select coalesce(sum(units), 0) into used_global from usage_events
    where kind = 'image' and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
    if used_global + p_units > p_global_per_day then return 'limit:global'; end if;
  end if;

  insert into usage_events (subject, user_id, kind, units, ref_id)
  values (p_subject, p_user_id, 'image', p_units, p_ref_id)
  returning id into new_id;
  return new_id::text;
end;
$$;

revoke all on function public.reserve_image_quota from public, anon, authenticated;
