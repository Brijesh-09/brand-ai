-- Intelligent Visual Asset Engine: user uploads (stored privately, analysed by Gemini),
-- uploads attached to generations, and the upload usage kind.

create table if not exists public.uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  guest_id text,
  brand_id uuid references public.brands (id) on delete set null,
  -- Private storage path (served only through short-lived signed URLs).
  path text not null,
  mime text not null,
  width int not null,
  height int not null,
  bytes int not null,
  -- Gemini image understanding (description, kind, focus point, colours, style notes, suggested role).
  analysis jsonb,
  created_at timestamptz not null default now(),
  constraint uploads_owner check (user_id is not null or guest_id is not null)
);
create index if not exists uploads_user_idx on public.uploads (user_id, created_at desc);
create index if not exists uploads_guest_idx on public.uploads (guest_id, created_at desc);

alter table public.uploads enable row level security;
drop policy if exists "uploads: owner read" on public.uploads;
create policy "uploads: owner read" on public.uploads
  for select to authenticated using ((select auth.uid()) = user_id);

-- Uploads chosen for a generation, with the role the user picked: [{ "id": "...", "role": "subject" }].
alter table public.generations add column if not exists uploads jsonb not null default '[]'::jsonb;

-- Allow metering uploads and background swaps.
alter table public.usage_events drop constraint if exists usage_events_kind_check;
alter table public.usage_events
  add constraint usage_events_kind_check check (kind in ('scan', 'ideas', 'post', 'regenerate', 'image', 'upload', 'visual'));
