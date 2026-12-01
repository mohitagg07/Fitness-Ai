-- VYRN v22 — account-level daily wellness reminder preferences.
-- Additive only. Existing on-device reminder schedules continue to work;
-- this table lets the authenticated app synchronise choices across devices.
-- Apply after MIGRATION_v21_decision_runs.sql.

begin;

create table if not exists public.athlete_wellness_reminder_preferences (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    hydration_enabled boolean not null default false,
    protein_enabled boolean not null default false,
    sleep_enabled boolean not null default false,
    bedtime_local time not null default time '22:00',
    gym_time_local time,
    updated_at timestamptz not null default now()
);

alter table public.athlete_wellness_reminder_preferences enable row level security;

drop policy if exists "Athletes read own wellness reminder preferences"
    on public.athlete_wellness_reminder_preferences;
create policy "Athletes read own wellness reminder preferences"
    on public.athlete_wellness_reminder_preferences
    for select using (auth.uid() = user_id);

-- Writes are server-managed after the API validates the authenticated user.
commit;
