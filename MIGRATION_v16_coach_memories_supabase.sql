-- VYRN v16 — durable, user-scoped Coach memory in Supabase.
-- Apply this migration in the Supabase SQL Editor before relying on persistent
-- Coach memory in production. It does not delete or rewrite existing facts.
--
-- The backend uses the service role, but every application query still filters
-- by the authenticated user's ID. RLS also protects direct client access.

begin;

create table if not exists public.coach_memories (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    fact text not null,
    category text not null default 'general',
    source text not null default 'manual',
    legacy_id text,
    created_at timestamptz not null default now(),
    constraint coach_memories_fact_length
        check (char_length(btrim(fact)) between 3 and 500),
    constraint coach_memories_category_allowed
        check (category in (
            'schedule',
            'food_preference',
            'equipment',
            'injury',
            'coaching_style',
            'goal_progress',
            'recovery_pattern',
            'general'
        )),
    constraint coach_memories_source_allowed
        check (source in ('manual', 'automatic', 'legacy_import')),
    constraint coach_memories_legacy_unique
        unique (user_id, legacy_id)
);

create index if not exists coach_memories_user_created_idx
    on public.coach_memories (user_id, created_at desc);

create index if not exists coach_memories_user_category_idx
    on public.coach_memories (user_id, category, created_at desc);

alter table public.coach_memories enable row level security;

drop policy if exists "Users can read own Coach memories"
    on public.coach_memories;
create policy "Users can read own Coach memories"
    on public.coach_memories
    for select
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists "Users can add own Coach memories"
    on public.coach_memories;
create policy "Users can add own Coach memories"
    on public.coach_memories
    for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "Users can delete own Coach memories"
    on public.coach_memories;
create policy "Users can delete own Coach memories"
    on public.coach_memories
    for delete
    to authenticated
    using (auth.uid() = user_id);

revoke all on public.coach_memories from anon;
grant select, insert, delete on public.coach_memories to authenticated;
grant all on public.coach_memories to service_role;

comment on table public.coach_memories is
    'Durable, athlete-owned personal facts used by VYRN Coach. Automatic facts are written only after explicit opt-in.';
comment on column public.coach_memories.source is
    'manual: athlete saved; automatic: athlete opted in; legacy_import: migrated from the previous Chroma store.';
comment on column public.coach_memories.legacy_id is
    'Old Chroma document ID, used to make one-time migration idempotent.';

commit;
