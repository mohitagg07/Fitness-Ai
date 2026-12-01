-- v21 — durable, idempotent Daily Mission decision runs.
-- Additive only: no existing decision, notification, profile, workout, or
-- programme rows are deleted or rewritten. Apply after v20.

CREATE TABLE IF NOT EXISTS public.decision_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    run_type TEXT NOT NULL DEFAULT 'daily_mission',
    local_date DATE NOT NULL,
    timezone_name TEXT NOT NULL DEFAULT 'UTC',
    idempotency_key TEXT NOT NULL,
    graph_version TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'proposed'
        CHECK (status IN ('proposed', 'approved', 'rejected', 'applied', 'superseded', 'expired')),
    decision_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
    missing_inputs JSONB NOT NULL DEFAULT '[]'::jsonb,
    policy_events JSONB NOT NULL DEFAULT '[]'::jsonb,
    source_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_decision_runs_user_idempotency
    ON public.decision_runs (user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_decision_runs_user_local_date
    ON public.decision_runs (user_id, local_date DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_decision_runs_user_status
    ON public.decision_runs (user_id, status, updated_at DESC);

ALTER TABLE public.ai_decisions
    ADD COLUMN IF NOT EXISTS decision_run_id UUID
    REFERENCES public.decision_runs(id) ON DELETE SET NULL;
ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS decision_run_id UUID
    REFERENCES public.decision_runs(id) ON DELETE SET NULL;

ALTER TABLE public.decision_runs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'decision_runs'
          AND policyname = 'Users own decision runs'
    ) THEN
        EXECUTE 'CREATE POLICY "Users own decision runs"
            ON public.decision_runs
            FOR ALL
            USING (auth.uid() = user_id)
            WITH CHECK (auth.uid() = user_id)';
    END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE ON public.decision_runs TO authenticated;
