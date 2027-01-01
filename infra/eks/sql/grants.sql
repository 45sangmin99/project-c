-- 각 데이터베이스에서 그 환경의 migrate 역할로 실행한다.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() NOT IN ('sphinx_dev','sphinx_prod') OR
     current_user<>current_database()||'_migrate'
  THEN RAISE EXCEPTION 'Wrong database or migration owner'; END IF;
END $$;
SELECT current_database()||'_api' AS api,current_database()||'_web' AS web,
       current_database()||'_relay' AS relay,current_database()||'_worker' AS worker
\gset
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"api",:"web",:"worker",:"relay";

GRANT SELECT, INSERT (provider,subject,name), UPDATE (name) ON identity_users TO :"web";
GRANT SELECT, INSERT, DELETE ON identity_sessions TO :"web";
GRANT SELECT (user_id,effective_at) ON identity_suspensions TO :"web",:"relay";
GRANT SELECT, INSERT, UPDATE (value,state,updated_at) ON attempt_snapshots TO :"web";

GRANT SELECT (id,provider,name,role,created_at) ON identity_users TO :"api",:"relay";
GRANT SELECT, INSERT, DELETE ON identity_suspensions TO :"api";
GRANT SELECT, INSERT, UPDATE (name,contact) ON organizations TO :"api";
GRANT SELECT, INSERT, DELETE, UPDATE (created_at) ON memberships TO :"api";
GRANT INSERT ON admin_logs, proctoring_access_logs TO :"api";
-- 기업 평가 권한은 db:migrate에서 API_DB_ROLE을 지정해 assessment-access.ts 한 곳에서 부여한다.
GRANT SELECT, INSERT, UPDATE, DELETE ON authored_problems,
 proctoring_events,proctoring_phones,proctoring_photos,proctoring_segments,proctoring_sessions,
 proctoring_statuses,proctoring_verdicts TO :"api";
GRANT SELECT, INSERT, UPDATE (listed, current_version_id) ON public.problems TO :"api";
GRANT SELECT, INSERT, UPDATE (state, materials_key, failure, lease, lease_until, published_at) ON public.problem_versions TO :"api";
GRANT SELECT (version_id, conditions), INSERT ON public.problem_version_secrets TO :"api";
GRANT SELECT, INSERT, UPDATE (verified_at) ON public.problem_uploads TO :"api";
GRANT SELECT, INSERT ON public.problem_revisions, public.problem_files, public.problem_ratings TO :"api";
GRANT INSERT ON public.problem_publication_actions TO :"api";

GRANT SELECT, INSERT, UPDATE ON workspaces, workspace_tasks, workspace_consents TO :"api";
GRANT SELECT, INSERT ON workspace_guests TO :"api";
GRANT SELECT, INSERT, UPDATE ON workspace_trial_limits TO :"api";
GRANT SELECT, DELETE ON workspace_guests, workspace_trial_limits TO :"worker";
GRANT SELECT ON workspace_guests TO :"relay";
GRANT SELECT, INSERT ON workspace_batches, workspace_written_reviews, workspace_requests, workspace_tickets TO :"api";
GRANT SELECT ON workspace_runtime_controls TO :"api",:"worker";
GRANT SELECT, UPDATE ON workspaces, workspace_consents TO :"worker";
GRANT SELECT, INSERT, UPDATE, DELETE ON workspace_tasks TO :"worker";
GRANT SELECT, DELETE ON workspace_batches, workspace_tickets TO :"worker";
GRANT SELECT (attempt_id) ON workspace_written_reviews TO :"worker";
GRANT SELECT, UPDATE (disconnected_at, last_activity_at) ON workspaces TO :"relay";
GRANT SELECT, DELETE ON workspace_tickets TO :"relay";
GRANT SELECT ON workspace_tasks TO :"relay";
GRANT SELECT (id,problem_id,state,request,details) ON problem_versions TO :"relay";
GRANT SELECT (version_id,conditions) ON problem_version_secrets TO :"relay";
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO :"api";
COMMIT;
