-- 수동 최초 설치 전용. 운영 중인 동명 DB 또는 역할을 변경하지 않는다.
-- psql -X -d postgres -f initialize.sql
\set ON_ERROR_STOP on
DO $$
BEGIN
  IF current_database() <> 'postgres'
    OR EXISTS (SELECT FROM pg_database WHERE datname IN ('sphinx_dev','sphinx_prod'))
    OR EXISTS (SELECT FROM pg_roles WHERE rolname ~ '^sphinx_(dev|prod)_')
  THEN
    RAISE EXCEPTION 'Fresh, approved database names and roles required. Inspect existing grants first.';
  END IF;
END $$;
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT', 'sphinx_' || environment || '_' || component)
FROM unnest(ARRAY['dev','prod']) environment, unnest(ARRAY['web','api','worker','relay','migrate']) component
\gexec
CREATE ROLE sphinx_dev_ops LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
CREATE ROLE sphinx_prod_publish LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
-- 작업 후 이관 역할에 대한 관리자 멤버십은 운영자가 관리한다.
GRANT sphinx_dev_migrate,sphinx_prod_migrate TO CURRENT_USER;
CREATE DATABASE sphinx_dev OWNER sphinx_dev_migrate;
CREATE DATABASE sphinx_prod OWNER sphinx_prod_migrate;
REVOKE ALL ON DATABASE sphinx_dev,sphinx_prod FROM PUBLIC;
GRANT CONNECT ON DATABASE sphinx_dev TO sphinx_dev_web,sphinx_dev_api,sphinx_dev_worker,sphinx_dev_relay,sphinx_dev_ops;
GRANT CONNECT ON DATABASE sphinx_prod TO sphinx_prod_web,sphinx_prod_api,sphinx_prod_worker,sphinx_prod_relay,sphinx_prod_publish;
-- 비밀번호는 이 스크립트에 넣지 않는다. 승인된 보안 저장소에서 역할별로 발급한다.
