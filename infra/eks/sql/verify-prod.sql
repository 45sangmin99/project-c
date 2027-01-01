-- Run as the migration owner on the dedicated production instance.
\set ON_ERROR_STOP on
DO $check$
DECLARE
  r text;
BEGIN
  IF current_database() <> 'sphinx_prod' OR current_user <> 'sphinx_prod_migrate'
     OR NOT EXISTS (SELECT FROM pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl)
     OR EXISTS (SELECT FROM pg_database WHERE datname = 'sphinx_dev')
     OR EXISTS (SELECT FROM pg_roles WHERE rolname LIKE 'sphinx\_dev\_%')
  THEN
    RAISE EXCEPTION 'Expected an isolated production database over TLS';
  END IF;
  FOREACH r IN ARRAY ARRAY['sphinx_prod_api','sphinx_prod_web','sphinx_prod_worker',
                          'sphinx_prod_relay','sphinx_prod_ops','sphinx_prod_publish'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=r AND rolcanlogin AND NOT rolsuper
                       AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolbypassrls AND NOT rolreplication)
       OR NOT has_database_privilege(r,current_database(),'CONNECT')
       OR pg_has_role(r,current_user,'MEMBER')
       OR has_schema_privilege(r,'public','CREATE')
       OR has_table_privilege(r,'public.identity_users','DELETE')
       OR has_column_privilege(r,'public.identity_users','role','UPDATE') THEN
      RAISE EXCEPTION 'Unexpected production privilege for %',r;
    END IF;
  END LOOP;
  IF has_table_privilege('sphinx_prod_relay','public.workspace_tasks','INSERT')
     OR has_table_privilege('sphinx_prod_worker','public.identity_sessions','SELECT')
     OR has_table_privilege('sphinx_prod_api','public.workspace_runtime_controls','UPDATE')
     OR has_table_privilege('sphinx_prod_api','public.hiring_trials','SELECT')
     OR NOT has_column_privilege('sphinx_prod_api','public.hiring_trials','person_id','SELECT')
     OR NOT has_column_privilege('sphinx_prod_api','public.memberships','created_at','UPDATE')
     OR NOT has_table_privilege('sphinx_prod_api','public.workspace_tasks','INSERT')
     OR NOT has_table_privilege('sphinx_prod_ops','sphinx_ops.checkpoints','SELECT')
     OR has_table_privilege('sphinx_prod_ops','public.workspaces','SELECT')
     OR has_table_privilege('sphinx_prod_publish','public.problem_version_secrets','SELECT')
  THEN
    RAISE EXCEPTION 'Unexpected production service grants';
  END IF;
END $check$;
