-- 일회성 검증에만 사용한 운영 역할의 암호를 폐기한다. 상시 계정은 대상이 아니다.
\set ON_ERROR_STOP on
BEGIN;
DO $check$
DECLARE
  r text;
BEGIN
  IF current_database()<>'postgres' OR NOT EXISTS (SELECT FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
     OR NOT EXISTS (SELECT FROM pg_database WHERE datname='sphinx' AND pg_get_userbyid(datdba)=current_user)
     OR NOT EXISTS (SELECT FROM pg_database WHERE datname='sphinx_prod' AND pg_get_userbyid(datdba)='sphinx_prod_migrate')
  THEN RAISE EXCEPTION 'Wrong target'; END IF;
  FOREACH r IN ARRAY ARRAY['sphinx_prod_migrate','sphinx_prod_web','sphinx_prod_api','sphinx_prod_worker',
                           'sphinx_prod_relay','sphinx_prod_ops','sphinx_prod_publish'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname=r AND rolcanlogin AND rolvaliduntil IS NOT NULL
                   AND rolvaliduntil <= now()+interval '31 minutes') THEN
      RAISE EXCEPTION 'Unexpected non-test role %',r;
    END IF;
    EXECUTE format('ALTER ROLE %I NOLOGIN PASSWORD NULL',r);
  END LOOP;
END $check$;
COMMIT;
