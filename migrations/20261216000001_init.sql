-- Memory Garden — initial schema for the AWS Amplify (Gen 3) backend.
--
-- Aligned with the official full-stack tutorial on 2026-12-15:
-- https://docs.aws.amazon.com/amplify/latest/userguide/getting-started-tutorial-fullstack.html
-- Key facts used here:
--   * `auth.uid()` returns the signed-in user's id (managed Better Auth).
--   * Tables live in `public`, RLS is enabled, policies target the
--     `authenticated` role, and table privileges are granted explicitly —
--     a new table stays closed until you grant access.
--   * The publishable key is public; these policies are what keep each
--     family's garden private. Anonymous callers get no grants at all.
--
-- Demo note: the fictional Maple Creek seed garden is client-side only
-- (src/lib/seed.ts). Nothing in this migration inserts demo rows, so a
-- fresh deployment starts with empty tables and the app falls back to the
-- local demo garden until a user signs in (see src/lib/storage.ts).

create extension if not exists pgcrypto;

create table public.gardens (
  id          uuid primary key default gen_random_uuid(),
  owner_id    text not null default auth.uid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

create index gardens_owner_id_idx on public.gardens (owner_id);

create table public.memories (
  id             uuid primary key default gen_random_uuid(),
  garden_id      uuid not null references public.gardens(id) on delete cascade,
  kind           text not null check (kind in ('photo', 'voice', 'note', 'milestone')),
  title_en       text not null,
  title_cn       text not null,
  body_en        text not null default '',
  body_cn        text not null default '',
  media_key      text,
  bloom_color    text,
  transcript     text,
  transcript_zh  text,
  transcript_en  text,
  is_demo_voice  boolean not null default false,
  author_label   text,
  anchor_id      text not null,
  plant_seed     integer not null,
  planted_at     timestamptz not null default now(),
  created_at     timestamptz not null default now()
);

create index memories_garden_id_idx on public.memories (garden_id);
create index memories_planted_at_idx on public.memories (planted_at);

create table public.waterings (
  id          uuid primary key default gen_random_uuid(),
  memory_id   uuid not null references public.memories(id) on delete cascade,
  kind        text not null check (kind in ('note', 'photo', 'voice')),
  body        text not null default '',
  media_key   text,
  created_at  timestamptz not null default now()
);

create index waterings_memory_id_idx on public.waterings (memory_id);

-- ---------------------------------------------------------------------------
-- Row-level security: a signed-in user sees only their own garden tree.
-- ---------------------------------------------------------------------------

alter table public.gardens enable row level security;
alter table public.memories enable row level security;
alter table public.waterings enable row level security;

create policy "gardens_own_select" on public.gardens
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "gardens_own_insert" on public.gardens
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "gardens_own_update" on public.gardens
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "gardens_own_delete" on public.gardens
  for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "memories_own_select" on public.memories
  for select to authenticated using (
    exists (select 1 from public.gardens g
            where g.id = memories.garden_id
              and g.owner_id = (select auth.uid()))
  );
create policy "memories_own_insert" on public.memories
  for insert to authenticated with check (
    exists (select 1 from public.gardens g
            where g.id = memories.garden_id
              and g.owner_id = (select auth.uid()))
  );
create policy "memories_own_update" on public.memories
  for update to authenticated
  using (
    exists (select 1 from public.gardens g
            where g.id = memories.garden_id
              and g.owner_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.gardens g
            where g.id = memories.garden_id
              and g.owner_id = (select auth.uid()))
  );
create policy "memories_own_delete" on public.memories
  for delete to authenticated using (
    exists (select 1 from public.gardens g
            where g.id = memories.garden_id
              and g.owner_id = (select auth.uid()))
  );

create policy "waterings_own_select" on public.waterings
  for select to authenticated using (
    exists (select 1 from public.memories m
            join public.gardens g on g.id = m.garden_id
            where m.id = waterings.memory_id
              and g.owner_id = (select auth.uid()))
  );
create policy "waterings_own_insert" on public.waterings
  for insert to authenticated with check (
    exists (select 1 from public.memories m
            join public.gardens g on g.id = m.garden_id
            where m.id = waterings.memory_id
              and g.owner_id = (select auth.uid()))
  );
create policy "waterings_own_update" on public.waterings
  for update to authenticated
  using (
    exists (select 1 from public.memories m
            join public.gardens g on g.id = m.garden_id
            where m.id = waterings.memory_id
              and g.owner_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.memories m
            join public.gardens g on g.id = m.garden_id
            where m.id = waterings.memory_id
              and g.owner_id = (select auth.uid()))
  );
create policy "waterings_own_delete" on public.waterings
  for delete to authenticated using (
    exists (select 1 from public.memories m
            join public.gardens g on g.id = m.garden_id
            where m.id = waterings.memory_id
              and g.owner_id = (select auth.uid()))
  );

grant select, insert, update, delete on public.gardens to authenticated;
grant select, insert, update, delete on public.memories to authenticated;
grant select, insert, update, delete on public.waterings to authenticated;
