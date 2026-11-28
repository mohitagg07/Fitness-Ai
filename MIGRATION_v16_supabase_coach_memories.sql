-- VYRN v16 — durable, user-scoped Coach memory in Supabase.
-- Apply after MIGRATION_v15_coach_memory_consent.sql and before deploying
-- the backend that reads/writes public.coach_memories.
--
-- Personal memory facts must not live only in the API container filesystem:
-- Render Free instances use ephemeral storage and can lose local files on
-- restart, deploy or spin-down.

begin;

create table if not exists public.coach_memories (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    fact text not null check (char_length(btrim(fact)) between 3 and 500),
    fact_normalized text not null,
    category text not null default 'general'
        check (char_length(category) between 1 and 48),
    created_at timestamptz not null default now(),
    constraint coach_memories_user_fact_unique unique (user_id, fact_normalized)
);

create index if not exists idx_coach_memories_user_created
    on public.coach_memories (user_id, created_at desc);

alter table public.coach_memories enable row level security;

drop policy if exists coach_memories_select_own on public.coach_memories;
create policy coach_memories_select_own
    on public.coach_memories
    for select
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists coach_memories_insert_own on public.coach_memories;
create policy coach_memories_insert_own
    on public.coach_memories
    for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists coach_memories_delete_own on public.coach_memories;
create policy coach_memories_delete_own
    on public.coach_memories
    for delete
    to authenticated
    using (auth.uid() = user_id);

grant select, insert, delete on public.coach_memories to authenticated;
grant all on public.coach_memories to service_role;

comment on table public.coach_memories is
    'Durable personal Coach facts. Every row belongs to one profile; automatic capture is gated by profiles.coach_auto_memory_enabled.';

commit;
