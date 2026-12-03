-- VYRN v25 — idempotent workout lifecycle transitions.
-- Apply after MIGRATION_v14_complete_training_journey.sql.
-- Pause/resume/abandon now replay the original result after an ambiguous retry.

begin;

create table if not exists public.workout_session_transition_requests (
    id uuid primary key default gen_random_uuid(),
    session_id uuid not null references public.workout_sessions(id) on delete cascade,
    user_id uuid not null references public.profiles(id) on delete cascade,
    client_request_id text not null check (char_length(btrim(client_request_id)) between 8 and 240),
    action text not null check (action in ('pause', 'resume', 'abandon')),
    result jsonb not null check (jsonb_typeof(result) = 'object'),
    created_at timestamptz not null default now(),
    unique (session_id, user_id, client_request_id)
);

create index if not exists idx_workout_transition_requests_user
    on public.workout_session_transition_requests(user_id, created_at desc);

alter table public.workout_session_transition_requests enable row level security;
revoke all privileges on table public.workout_session_transition_requests from anon, authenticated;
grant all privileges on table public.workout_session_transition_requests to service_role;

create or replace function public.transition_workout_session_idempotent(
    p_user_id uuid,
    p_session_id uuid,
    p_action text,
    p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_session public.workout_sessions;
    v_existing public.workout_session_transition_requests;
    v_now timestamptz := now();
    v_result jsonb;
begin
    if p_user_id is null or p_session_id is null
       or nullif(btrim(coalesce(p_client_request_id, '')), '') is null
       or char_length(p_client_request_id) < 8
       or char_length(p_client_request_id) > 240
       or p_action not in ('pause', 'resume', 'abandon') then
        raise exception 'INVALID_SESSION_TRANSITION_REQUEST' using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtextextended(
        p_session_id::text || ':' || p_user_id::text || ':' || p_client_request_id, 0
    ));

    select * into v_existing
      from public.workout_session_transition_requests
     where session_id = p_session_id
       and user_id = p_user_id
       and client_request_id = p_client_request_id
     limit 1;
    if found then
        if v_existing.action <> p_action then
            raise exception 'SESSION_TRANSITION_IDEMPOTENCY_CONFLICT' using errcode = '22023';
        end if;
        return v_existing.result;
    end if;

    select * into v_session
      from public.workout_sessions
     where id = p_session_id and user_id = p_user_id
     for update;
    if not found then
        raise exception 'SESSION_NOT_FOUND' using errcode = 'P0002';
    end if;

    if p_action = 'pause' and v_session.status = 'active' then
        update public.workout_sessions
           set status = 'paused', paused_at = v_now
         where id = p_session_id and user_id = p_user_id
         returning * into v_session;
    elsif p_action = 'resume' and v_session.status = 'paused' then
        update public.workout_sessions
           set status = 'active',
               paused_duration_seconds = paused_duration_seconds +
                   greatest(0, floor(extract(epoch from (v_now - coalesce(paused_at, v_now))))::integer),
               paused_at = null
         where id = p_session_id and user_id = p_user_id
         returning * into v_session;
    elsif p_action = 'abandon' and v_session.status in ('active', 'paused') then
        update public.workout_sessions
           set status = 'abandoned',
               finished_at = v_now,
               paused_duration_seconds = paused_duration_seconds +
                   case when status = 'paused' and paused_at is not null
                        then greatest(0, floor(extract(epoch from (v_now - paused_at)))::integer)
                        else 0 end,
               paused_at = null
         where id = p_session_id and user_id = p_user_id
         returning * into v_session;
    else
        raise exception 'INVALID_SESSION_TRANSITION' using errcode = '22023';
    end if;

    v_result := to_jsonb(v_session);
    insert into public.workout_session_transition_requests(
        session_id, user_id, client_request_id, action, result
    ) values (p_session_id, p_user_id, p_client_request_id, p_action, v_result);

    return v_result;
end;
$$;

revoke all on function public.transition_workout_session_idempotent(uuid, uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.transition_workout_session_idempotent(uuid, uuid, text, text)
    to service_role;

comment on function public.transition_workout_session_idempotent(uuid, uuid, text, text) is
    'Idempotently applies a pause/resume/abandon command and returns the original result on retry. Backend service-role only.';

commit;
