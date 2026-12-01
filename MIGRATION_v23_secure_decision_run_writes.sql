-- VYRN v23 — make durable Daily Mission decisions server-write-only.
-- Apply after MIGRATION_v21_decision_runs.sql and MIGRATION_v22_wellness_reminder_preferences.sql.
--
-- v21 originally granted authenticated INSERT/UPDATE and an ALL policy.
-- That allowed a client to rewrite decision payloads, evidence, policy events
-- or lifecycle status. The backend service-role client is the trusted writer.

begin;

alter table public.decision_runs enable row level security;

drop policy if exists "Users own decision runs" on public.decision_runs;
drop policy if exists "Users read own decision runs" on public.decision_runs;

revoke all privileges on table public.decision_runs from anon, authenticated;
grant select on table public.decision_runs to authenticated;
grant all privileges on table public.decision_runs to service_role;

create policy "Users read own decision runs"
    on public.decision_runs
    for select
    using (auth.uid() = user_id);

comment on table public.decision_runs is
    'Server-authored, idempotent athlete decision history. Authenticated users may read their own rows; all writes are performed by the trusted backend.';

commit;
