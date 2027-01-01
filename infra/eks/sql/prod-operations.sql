-- Production has no dev test ledger. The operator sees storage metadata only.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'sphinx_prod' OR current_user <> 'sphinx_prod_migrate'
    THEN RAISE EXCEPTION 'Wrong production database or owner'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS sphinx_ops;
REVOKE ALL ON SCHEMA sphinx_ops FROM PUBLIC;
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

GRANT USAGE ON SCHEMA sphinx_ops TO sphinx_prod_ops;
GRANT SELECT ON sphinx_ops.checkpoints TO sphinx_prod_ops;
GRANT SELECT,INSERT,UPDATE (drain_owner,changed_at) ON public.workspace_runtime_controls TO sphinx_prod_ops;
COMMIT;
