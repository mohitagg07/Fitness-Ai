-- VYRN v19 — invite-only athlete groups and privacy-first leaderboards.
-- Apply after MIGRATION_v18_form_analysis.sql.
-- Leaderboards expose only completed-session counts and display aliases.

begin;

create table if not exists public.community_groups (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(name) between 2 and 48),
    owner_user_id uuid not null references public.profiles(id) on delete cascade,
    invite_code_hash text not null unique,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.community_group_members (
    id uuid primary key default gen_random_uuid(),
    group_id uuid not null references public.community_groups(id) on delete cascade,
    user_id uuid not null references public.profiles(id) on delete cascade,
    display_name text not null check (char_length(display_name) between 1 and 40),
    role text not null default 'member' check (role in ('owner', 'member')),
    show_on_leaderboard boolean not null default false,
    joined_at timestamptz not null default now(),
    unique (group_id, user_id)
);

create index if not exists idx_community_group_members_user
    on public.community_group_members(user_id, joined_at desc);
create index if not exists idx_community_group_members_group_visibility
    on public.community_group_members(group_id, show_on_leaderboard, joined_at);

create or replace function public.is_community_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.community_group_members m
        where m.group_id = p_group_id
          and m.user_id = auth.uid()
    );
$$;

revoke all on function public.is_community_group_member(uuid) from public;
grant execute on function public.is_community_group_member(uuid) to authenticated;

alter table public.community_groups enable row level security;
alter table public.community_group_members enable row level security;

drop policy if exists "Group members can view their groups" on public.community_groups;
create policy "Group members can view their groups"
    on public.community_groups
    for select using (public.is_community_group_member(id));

drop policy if exists "Group members can view opted-in group members" on public.community_group_members;
create policy "Group members can view opted-in group members"
    on public.community_group_members
    for select using (public.is_community_group_member(group_id));

-- Group creation, joining, visibility changes and invite rotation use the
-- authenticated API + service role. Authenticated clients receive no direct
-- write policies, so invite hashes and membership roles cannot be forged.

commit;
