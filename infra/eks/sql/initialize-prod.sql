-- 기존 RDS의 postgres에서 한 번만 실행한다. 개발 DB와 기존 역할은 변경하지 않는다.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='3s';
DO $check$
BEGIN
  IF current_database() <> 'postgres' OR NOT pg_try_advisory_lock(1397770328, 731)
     OR NOT EXISTS (SELECT FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
     OR NOT EXISTS (SELECT FROM pg_database WHERE datname='sphinx' AND datallowconn
                    AND datdba=(SELECT oid FROM pg_roles WHERE rolname=current_user))
     OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname=current_user AND rolcreatedb AND rolcreaterole)
     OR EXISTS (SELECT FROM pg_database d, LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) acl
                WHERE d.datname IN ('sphinx','sphinx_dev') AND acl.grantee=0 AND acl.privilege_type='CONNECT')
     OR EXISTS (SELECT FROM pg_database WHERE datname='sphinx_prod')
     OR EXISTS (SELECT FROM pg_roles WHERE rolname ~ '^sphinx_prod_')
  THEN
    RAISE EXCEPTION 'Check shared DB owner, TLS, development access and existing production objects';
  END IF;
END $check$;
-- DB가 생성되고 양방향 접근 검사가 끝날 때까지 로그인을 허용하지 않는다.
SELECT format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT',
              'sphinx_prod_' || component)
FROM unnest(ARRAY['web','api','worker','relay','migrate','ops','publish']) component
\gexec
GRANT sphinx_prod_migrate TO CURRENT_USER WITH SET TRUE, INHERIT FALSE;
COMMIT;

-- CREATE DATABASE는 트랜잭션 밖에서 실행해야 한다. 초기 PUBLIC 접근을 차단한다.
CREATE DATABASE sphinx_prod OWNER sphinx_prod_migrate TEMPLATE template0
  ALLOW_CONNECTIONS false CONNECTION LIMIT 32;
BEGIN;
SET LOCAL ROLE sphinx_prod_migrate;
REVOKE ALL ON DATABASE sphinx_prod FROM PUBLIC;
GRANT CONNECT ON DATABASE sphinx_prod TO sphinx_prod_web, sphinx_prod_api, sphinx_prod_worker,
    sphinx_prod_relay, sphinx_prod_ops, sphinx_prod_publish;
ALTER DATABASE sphinx_prod ALLOW_CONNECTIONS true;
COMMIT;
SELECT pg_advisory_unlock(1397770328, 731);
