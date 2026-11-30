-- VYRN v18 — pose-derived form analysis history.
-- Apply after MIGRATION_v17_community_challenges.sql.
-- Raw video is processed transiently by the API and is never stored here.

begin;

create table if not exists public.form_analysis_sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    exercise_key text not null check (
        exercise_key in ('squat', 'deadlift', 'bench_press', 'push_up')
    ),
    camera_view text not null default 'side' check (camera_view in ('side')),
    duration_seconds numeric(6,2) not null check (duration_seconds between 1 and 30),
    reps_counted integer not null default 0 check (reps_counted between 0 and 100),
    movement_score integer check (movement_score between 0 and 100),
    confidence_pct integer not null check (confidence_pct between 0 and 100),
    model_version text not null,
    analysis_payload jsonb not null default '{}'::jsonb,
    consent_recorded_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);

create index if not exists idx_form_analysis_user_created
    on public.form_analysis_sessions(user_id, created_at desc);

alter table public.form_analysis_sessions enable row level security;

drop policy if exists "Athletes read own form analysis" on public.form_analysis_sessions;
create policy "Athletes read own form analysis"
    on public.form_analysis_sessions
    for select using (auth.uid() = user_id);

-- Inserts/deletes are performed by authenticated FastAPI routes using the
-- service role after validating the current user. No client may forge scores
-- or delete analysis evidence by writing directly through PostgREST.

commit;
