-- 최초 활성화 전에 승인된 운영 전용 자격 증명을 준비한다. 로그인 중인 계정은 변경하지 않는다.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL password_encryption='scram-sha-256';
DO $check$
DECLARE
  r text;
BEGIN
  IF current_database()<>'postgres' OR NOT EXISTS (SELECT FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
     OR NOT EXISTS (SELECT FROM pg_database WHERE datname='sphinx' AND pg_get_userbyid(datdba)=current_user)
     OR NOT EXISTS (SELECT FROM pg_database WHERE datname='sphinx_prod' AND pg_get_userbyid(datdba)='sphinx_prod_migrate')
     OR EXISTS (SELECT FROM pg_roles WHERE rolname ~ '^sphinx_' AND rolname !~ '^sphinx_prod_'
                AND rolname<>current_user AND has_database_privilege(oid,'sphinx_prod','CONNECT'))
  THEN
    RAISE EXCEPTION 'Wrong server or cross-environment access';
  END IF;
  FOREACH r IN ARRAY ARRAY['sphinx_prod_migrate','sphinx_prod_web','sphinx_prod_api','sphinx_prod_worker',
                           'sphinx_prod_relay','sphinx_prod_ops','sphinx_prod_publish'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=r AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb
                   AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls)
       OR has_database_privilege(r,'sphinx','CONNECT')
       OR NOT has_database_privilege(r,'sphinx_prod','CONNECT') THEN
      RAISE EXCEPTION 'Unexpected role %', r;
    END IF;
  END LOOP;
END $check$;
\password sphinx_prod_migrate
\password sphinx_prod_web
\password sphinx_prod_api
\password sphinx_prod_worker
\password sphinx_prod_relay
\password sphinx_prod_ops
\password sphinx_prod_publish
-- 일회성 검증은 정상 종료 시 즉시 잠그고, 중단 시에도 암호를 30분 후 만료시킨다.
\if :{?temporary}
SELECT (now()+interval '30 minutes')::text AS expiry
\gset
\else
\set expiry 'infinity'
\endif
SELECT format('ALTER ROLE %I LOGIN VALID UNTIL %L', 'sphinx_prod_' || component, :'expiry')
FROM unnest(ARRAY['web','api','worker','relay','migrate','ops','publish']) component
\gexec
COMMIT;
