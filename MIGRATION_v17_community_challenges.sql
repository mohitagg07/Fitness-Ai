-- VYRN v17 — athlete challenge and event participation.
-- Apply after MIGRATION_v16_athlete_rewards.sql.
-- The catalogue and all progress are server-owned; this table stores only
-- the athlete's participation intent. Progress is computed from verified
-- workout_sessions rows and is never self-awarded by a client.

begin;

create table if not exists public.athlete_community_memberships (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    item_type text not null check (item_type in ('challenge', 'event')),
    item_key text not null check (char_length(item_key) between 2 and 80),
    status text not null default 'active'
        check (status in ('active', 'cancelled')),
    joined_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, item_type, item_key)
);

create index if not exists idx_athlete_community_memberships_user
    on public.athlete_community_memberships(user_id, item_type, status, joined_at desc);

alter table public.athlete_community_memberships enable row level security;

drop policy if exists "Athletes read their community memberships"
    on public.athlete_community_memberships;
create policy "Athletes read their community memberships"
    on public.athlete_community_memberships
    for select using (auth.uid() = user_id);

drop policy if exists "Athletes create their community memberships"
    on public.athlete_community_memberships;
create policy "Athletes create their community memberships"
    on public.athlete_community_memberships
    for insert with check (auth.uid() = user_id);

drop policy if exists "Athletes update their community memberships"
    on public.athlete_community_memberships;
create policy "Athletes update their community memberships"
    on public.athlete_community_memberships
    for update using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

commit;
