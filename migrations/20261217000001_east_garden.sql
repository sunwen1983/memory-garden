-- Add east-garden expansion unlock state to public.gardens.
-- Existing RLS policies (gardens_own_select / gardens_own_update) and
-- authenticated table grants on public.gardens already cover this column.

alter table public.gardens
  add column if not exists east_garden_unlocked boolean not null default false;
