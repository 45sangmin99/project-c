-- 전용 PostgreSQL 최초 설치 전용. 빈 인스턴스에서 DB 관리자 권한으로 한 번만 실행한다.
-- 비밀번호는 psql이 두 번씩 묻는다. 명령행이나 쿼리 문자열에 직접 적지 않는다.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'postgres' OR current_user <> 'sphinx_owner'
     OR EXISTS (SELECT FROM pg_database WHERE datname NOT IN ('postgres','template0','template1','rdsadmin'))
     OR EXISTS (SELECT FROM pg_roles WHERE rolname ~ '^sphinx_(dev|prod)_')
  THEN
    RAISE EXCEPTION 'Requires a new dedicated production instance without Sphinx databases or roles';
  END IF;
END $$;
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT', 'sphinx_prod_' || component)
FROM unnest(ARRAY['web','api','worker','relay','migrate','ops','publish']) component
\gexec
SET password_encryption = 'scram-sha-256';
\password sphinx_prod_migrate
\password sphinx_prod_web
\password sphinx_prod_api
\password sphinx_prod_worker
\password sphinx_prod_relay
\password sphinx_prod_ops
\password sphinx_prod_publish
GRANT sphinx_prod_migrate TO CURRENT_USER;
COMMIT;
CREATE DATABASE sphinx_prod OWNER sphinx_prod_migrate;
REVOKE ALL ON DATABASE sphinx_prod FROM PUBLIC;
GRANT CONNECT ON DATABASE sphinx_prod TO sphinx_prod_web, sphinx_prod_api, sphinx_prod_worker,
    sphinx_prod_relay, sphinx_prod_ops, sphinx_prod_publish;
