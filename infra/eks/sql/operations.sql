-- sphinx_dev_migrate로 0024 이상을 적용한 뒤 1회 설치한다.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'sphinx_dev' THEN RAISE EXCEPTION 'Only sphinx_dev'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS sphinx_ops;
REVOKE ALL ON SCHEMA sphinx_ops FROM PUBLIC;
CREATE TABLE IF NOT EXISTS sphinx_ops.runs (
  run_id text PRIMARY KEY CHECK (run_id ~ '^[0-9]{1,20}-[0-9]{1,4}$'),
  runtime_id text NOT NULL CHECK (runtime_id ~ '^sphinx-dev-[a-z0-9-]+$'),
  isolated boolean NOT NULL,
  namespace_uid uuid,
  phase text NOT NULL DEFAULT 'active' CHECK (phase IN ('active','closing','closed')),
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '1 hour',
  closed_at timestamptz,
  schedule_removed boolean NOT NULL DEFAULT false,
  CHECK ((phase='closed')=(closed_at IS NOT NULL))
);
-- 회수 담당자는 이름·정답·원문·인증 정보에 접근하지 않는다.
CREATE OR REPLACE VIEW sphinx_ops.checkpoints WITH (security_barrier) AS
SELECT w.runtime_id, w.id, w.state, w.ended_at, w.cleaned_at, w.submission_id,
       w.submission_ref, w.fallback_at, w.logs_incomplete, w.last_sequence, w.last_batch,
       w.backup_error_at, w.review_seen_at IS NOT NULL
          AND NOT EXISTS (SELECT FROM public.workspace_written_reviews r WHERE r.attempt_id=w.id) AS review_pending,
       EXISTS (SELECT FROM public.workspace_tasks t WHERE t.attempt_id=w.id
                 AND (t.ready OR t.internal_ip IS NOT NULL OR t.closed_at IS NULL)) AS assigned,
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
           'key',b.object_key,'first',b.first_sequence,'last',b.last_sequence,
           'batch',b.batch_number,'digest',b.digest) ORDER BY b.first_sequence)
         FROM public.workspace_batches b WHERE b.attempt_id=w.id),'[]'::jsonb) AS batches
FROM public.workspaces w WHERE w.runtime='kubernetes';
CREATE OR REPLACE VIEW sphinx_ops.run_attempts WITH (security_barrier) AS
SELECT DISTINCT test.run_id,req.attempt_id
FROM sphinx_ops.runs test JOIN public.workspace_requests req
 ON req.key LIKE 'eks-test-'||test.run_id||'-%'
JOIN public.workspaces w ON w.id=req.attempt_id AND w.runtime_id=test.runtime_id;
GRANT SELECT ON sphinx_ops.run_attempts TO sphinx_dev_ops;
GRANT USAGE ON SCHEMA sphinx_ops TO sphinx_dev_ops;
GRANT SELECT,INSERT,UPDATE (phase,namespace_uid,closed_at,schedule_removed)
  ON sphinx_ops.runs TO sphinx_dev_ops;
GRANT SELECT ON sphinx_ops.checkpoints TO sphinx_dev_ops;
GRANT SELECT,INSERT,UPDATE (drain_owner,changed_at) ON public.workspace_runtime_controls TO sphinx_dev_ops;
COMMIT;
