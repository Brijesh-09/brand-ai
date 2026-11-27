-- Primary marketing goal chosen during onboarding; steers ideas and creative strategy.
alter table public.brands add column if not exists goal text
  check (goal is null or goal in ('sales', 'reach', 'engagement', 'trust'));
