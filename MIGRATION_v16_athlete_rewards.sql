-- VYRN v16 — server-authoritative, idempotent athlete rewards.
-- Apply after MIGRATION_v15_coach_memory_consent.sql and before deploying
-- backend reward routes. This migration adds only reward accounting; it does
-- not alter workout, nutrition, recovery, or profile source records.

begin;

create table if not exists public.athlete_points_ledger (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    event_key text not null check (char_length(btrim(event_key)) between 1 and 240),
    reward_date date not null default current_date,
    event_type text not null check (
        event_type in ('training_day', 'recovery_checkin', 'protein_target', 'hydration_target')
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
grant select on public.athlete_points_ledger to service_role;
grant select on public.athlete_reward_balances to service_role;

create or replace function public.award_athlete_points(
    p_user_id uuid,
    p_event_key text,
    p_event_type text,
    p_points integer,
    p_metadata jsonb default '{}'::jsonb,
    p_reward_date date default null
)
returns table (awarded boolean, total_points bigint, cap_reached boolean)
language plpgsql
security definer
set search_path = public
as $vyrn_reward$
declare
    v_inserted_id uuid;
    v_total bigint;
    v_daily_points integer;
    v_reward_date date := coalesce(p_reward_date, current_date);
    v_daily_cap constant integer := 75;
begin
    if p_user_id is null then
        raise exception 'REWARD_USER_REQUIRED' using errcode = '22023';
    end if;
    if nullif(btrim(coalesce(p_event_key, '')), '') is null or char_length(p_event_key) > 240 then
        raise exception 'REWARD_EVENT_KEY_INVALID' using errcode = '22023';
    end if;
    if p_event_type is null or p_event_type not in ('training_day', 'recovery_checkin', 'protein_target', 'hydration_target') then
        raise exception 'REWARD_EVENT_TYPE_INVALID' using errcode = '22023';
    end if;
    if p_points is null or p_points < 1 or p_points > v_daily_cap then
        raise exception 'REWARD_POINTS_INVALID' using errcode = '22023';
    end if;
    if p_metadata is null or jsonb_typeof(p_metadata) is distinct from 'object' then
        raise exception 'REWARD_METADATA_INVALID' using errcode = '22023';
    end if;

    -- Serialize awards per athlete and backend calendar date. The unique
    -- event key then protects retries, while this lock protects the daily cap
    -- from two different reward events being awarded concurrently.
    perform pg_advisory_xact_lock(
        hashtextextended('athlete-rewards:' || p_user_id::text || ':' || v_reward_date::text, 0)
    );

    -- Idempotent retries return the current balance without spending the cap.
    perform 1
      from public.athlete_points_ledger
     where user_id = p_user_id and event_key = p_event_key;
    if found then
        select coalesce(b.total_points, 0)
          into v_total
          from public.athlete_reward_balances b
         where b.user_id = p_user_id;
        return query select false, coalesce(v_total, 0), false;
        return;
    end if;

    select coalesce(sum(points), 0)::integer
      into v_daily_points
      from public.athlete_points_ledger
     where user_id = p_user_id and reward_date = v_reward_date;

    if v_daily_points + p_points > v_daily_cap then
        select coalesce(b.total_points, 0)
          into v_total
          from public.athlete_reward_balances b
         where b.user_id = p_user_id;
        return query select false, coalesce(v_total, 0), true;
        return;
    end if;

    insert into public.athlete_points_ledger(
        user_id, event_key, event_type, points, metadata, reward_date
    )
    values (p_user_id, p_event_key, p_event_type, p_points, p_metadata, v_reward_date)
    on conflict (user_id, event_key) do nothing
    returning id into v_inserted_id;

    if v_inserted_id is null then
        select coalesce(b.total_points, 0)
          into v_total
          from public.athlete_reward_balances b
         where b.user_id = p_user_id;
        return query select false, coalesce(v_total, 0), false;
        return;
    end if;

    insert into public.athlete_reward_balances(user_id, total_points, updated_at)
    values (p_user_id, p_points, now())
    on conflict (user_id) do update
       set total_points = public.athlete_reward_balances.total_points + excluded.total_points,
           updated_at = now()
    returning total_points into v_total;

    return query select true, v_total, false;
end;
$vyrn_reward$;

revoke all on function public.award_athlete_points(uuid, text, text, integer, jsonb, date)
    from public, anon, authenticated;
grant execute on function public.award_athlete_points(uuid, text, text, integer, jsonb, date)
    to service_role;

comment on table public.athlete_points_ledger is
    'Append-only server-awarded points. event_key is unique per athlete; reward_date is used to enforce the daily award cap.';
comment on table public.athlete_reward_balances is
    'Cached lifetime point totals updated atomically by award_athlete_points.';
comment on function public.award_athlete_points(uuid, text, text, integer, jsonb, date) is
    'Atomically records a verified idempotent reward event, enforces a 75-point per-athlete backend-day cap, and increments the balance once. Service-role only.';

commit;
