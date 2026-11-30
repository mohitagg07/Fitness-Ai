-- VYRN v20 — cross-device notification preferences and delivery state.
-- Apply after MIGRATION_v19_community_groups.sql.

begin;

create table if not exists public.athlete_notification_preferences (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    push_enabled boolean not null default true,
    workout_reminders boolean not null default true,
    recovery_alerts boolean not null default true,
    nutrition_reminders boolean not null default false,
    challenge_updates boolean not null default true,
    weekly_review boolean not null default true,
    quiet_hours_enabled boolean not null default true,
    quiet_hours_start time not null default time '22:00',
    quiet_hours_end time not null default time '07:00',
    timezone_name text not null default 'UTC',
    updated_at timestamptz not null default now(),
    constraint athlete_notification_timezone_length
        check (char_length(timezone_name) between 1 and 80)
);

alter table public.notifications
    add column if not exists push_sent_at timestamptz;

create index if not exists idx_notifications_pending_push
    on public.notifications(user_id, created_at)
    where push_sent_at is null;

alter table public.athlete_notification_preferences enable row level security;

drop policy if exists "Athletes read own notification preferences"
    on public.athlete_notification_preferences;
create policy "Athletes read own notification preferences"
    on public.athlete_notification_preferences
    for select using (auth.uid() = user_id);

-- Preference writes and push-delivery timestamps are server-managed so
-- multi-device state and delivery retries have one authoritative source.

commit;
