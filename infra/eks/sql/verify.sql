-- 연결 실패는 별도로 실제 dev 역할을 사용해서도 확인한다.
\set ON_ERROR_STOP on
DO $$
DECLARE
  role_name text;
  target text;
  other_db text;
BEGIN
  FOREACH target IN ARRAY ARRAY['sphinx_dev','sphinx_prod'] LOOP
    other_db := CASE target WHEN 'sphinx_dev' THEN 'sphinx_prod' ELSE 'sphinx_dev' END;
    FOREACH role_name IN ARRAY ARRAY[target||'_api',target||'_web',target||'_worker',target||'_relay'] LOOP
      IF NOT has_database_privilege(role_name,target,'CONNECT') OR
         has_database_privilege(role_name,other_db,'CONNECT') OR
         pg_has_role(role_name,target||'_migrate','MEMBER') THEN
        RAISE EXCEPTION 'Cross-environment or migration access: %',role_name;
      END IF;
    END LOOP;
  END LOOP;
  IF has_column_privilege(current_database()||'_web','public.identity_users','role','UPDATE')
    OR has_table_privilege(current_database()||'_relay','public.workspace_tasks','INSERT')
    OR has_table_privilege(current_database()||'_worker','public.identity_sessions','SELECT')
    OR has_table_privilege(current_database()||'_worker','public.workspaces','DELETE')
    OR NOT has_table_privilege(current_database()||'_worker','public.workspace_guests','DELETE')
    OR NOT has_table_privilege(current_database()||'_api','public.workspace_trial_limits','UPDATE')
    OR NOT has_column_privilege(current_database()||'_relay','public.workspaces','last_activity_at','UPDATE')
    OR has_table_privilege(current_database()||'_api','public.workspace_runtime_controls','UPDATE')
    OR has_table_privilege(current_database()||'_api','public.hiring_trials','SELECT')
    OR NOT has_column_privilege(current_database()||'_api','public.hiring_trials','person_id','SELECT')
    OR NOT has_column_privilege(current_database()||'_api','public.memberships','created_at','UPDATE')
    OR NOT has_table_privilege(current_database()||'_api','public.workspace_tasks','INSERT') THEN
    RAISE EXCEPTION 'Unexpected service grants';
  END IF;
END $$;
