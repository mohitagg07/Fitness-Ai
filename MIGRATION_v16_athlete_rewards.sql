-- VYRN v16 — server-authoritative, idempotent athlete rewards.
-- Apply after MIGRATION_v15_coach_memory_consent.sql and before deploying
-- backend reward routes. This migration adds only reward accounting; it does
-- not alter workout, nutrition, recovery, or profile source records.

begin;

create table if not exists public.athlete_points_ledger (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    event_key text not null check (char_length(btrim(event_key)) between 1 and 240),
    event_type text not null check (
        event_type in ('training_day', 'recovery_checkin', 'protein_target', 'hydration_target', 'personal_record')
    ),
    points integer not null check (points between 1 and 500),
    metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
    created_at timestamptz not null default now(),
    unique (user_id, event_key)
);

create index if not exists idx_athlete_points_ledger_user_created
    on public.athlete_points_ledger(user_id, created_at desc);

create index if not exists idx_athlete_points_ledger_user_type
    on public.athlete_points_ledger(user_id, event_type, created_at desc);

create table if not exists public.athlete_reward_balances (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    total_points bigint not null default 0 check (total_points >= 0),
    updated_at timestamptz not null default now()
);

alter table public.athlete_points_ledger enable row level security;
alter table public.athlete_reward_balances enable row level security;

-- Clients cannot award or edit points. The FastAPI service-role backend is
-- the sole writer; reads also go through the authenticated FastAPI endpoint.
revoke all on public.athlete_points_ledger from public, anon, authenticated;
revoke all on public.athlete_reward_balances from public, anon, authenticated;
grant select, insert, update, delete on public.athlete_points_ledger to service_role;
grant select, insert, update, delete on public.athlete_reward_balances to service_role;

create or replace function public.award_athlete_points(
    p_user_id uuid,
    p_event_key text,
    p_event_type text,
    p_points integer,
    p_metadata jsonb default '{}'::jsonb
)
returns table (awarded boolean, total_points bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_inserted_id uuid;
    v_total bigint;
begin
    if p_user_id is null then
        raise exception 'REWARD_USER_REQUIRED' using errcode = '22023';
    end if;
    if nullif(btrim(coalesce(p_event_key, '')), '') is null or char_length(p_event_key) > 240 then
        raise exception 'REWARD_EVENT_KEY_INVALID' using errcode = '22023';
    end if;
    if p_event_type not in ('training_day', 'recovery_checkin', 'protein_target', 'hydration_target', 'personal_record') then
        raise exception 'REWARD_EVENT_TYPE_INVALID' using errcode = '22023';
    end if;
    if p_points is null or p_points < 1 or p_points > 500 then
        raise exception 'REWARD_POINTS_INVALID' using errcode = '22023';
    end if;
    if p_metadata is null or jsonb_typeof(p_metadata) is distinct from 'object' then
        raise exception 'REWARD_METADATA_INVALID' using errcode = '22023';
    end if;

    insert into public.athlete_points_ledger(user_id, event_key, event_type, points, metadata)
    values (p_user_id, p_event_key, p_event_type, p_points, p_metadata)
    on conflict (user_id, event_key) do nothing
    returning id into v_inserted_id;

    if v_inserted_id is not null then
        insert into public.athlete_reward_balances(user_id, total_points, updated_at)
        values (p_user_id, p_points, now())
        on conflict (user_id) do update
           set total_points = public.athlete_reward_balances.total_points + excluded.total_points,
               updated_at = now()
        returning public.athlete_reward_balances.total_points into v_total;
        return query select true, v_total;
        return;
    end if;

    select coalesce(b.total_points, 0)
      into v_total
      from public.athlete_reward_balances b
     where b.user_id = p_user_id;

    return query select false, coalesce(v_total, 0);
end;
$$;

revoke all on function public.award_athlete_points(uuid, text, text, integer, jsonb)
    from public, anon, authenticated;
grant execute on function public.award_athlete_points(uuid, text, text, integer, jsonb)
    to service_role;

comment on table public.athlete_points_ledger is
    'Append-only server-awarded points. event_key is unique per athlete to make event processing idempotent.';
comment on table public.athlete_reward_balances is
    'Cached lifetime point totals updated atomically by award_athlete_points.';
comment on function public.award_athlete_points(uuid, text, text, integer, jsonb) is
    'Atomically records one verified reward event and increments the athlete balance once. Service-role only.';

commit;
