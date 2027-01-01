-- dev 로그인 전용. 일반 마이그레이션과 분리하고 개발 DB의 소유자만 실행한다.
-- 재실행해도 기존 데이터/권한을 덮어쓰지 않는다. 모든 ID는 예시 전용이다.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
CREATE SCHEMA IF NOT EXISTS sphinx_demo_admin;
REVOKE ALL ON SCHEMA sphinx_demo_admin FROM PUBLIC;
SET LOCAL search_path = sphinx_demo_admin;

-- LIKE는 구조만 복제한다. 실제 회원, 지원자, 응시 기록, 인증 정보는 복사하지 않는다.
CREATE TABLE IF NOT EXISTS identity_users (LIKE public.identity_users INCLUDING ALL);
CREATE TABLE IF NOT EXISTS identity_suspensions (LIKE public.identity_suspensions INCLUDING ALL);
CREATE TABLE IF NOT EXISTS organizations (LIKE public.organizations INCLUDING ALL);
CREATE TABLE IF NOT EXISTS memberships (LIKE public.memberships INCLUDING ALL);
CREATE TABLE IF NOT EXISTS exams (LIKE public.exams INCLUDING ALL);
CREATE TABLE IF NOT EXISTS exam_invites (LIKE public.exam_invites INCLUDING ALL);
CREATE TABLE IF NOT EXISTS authored_problems (LIKE public.authored_problems INCLUDING ALL);
CREATE TABLE IF NOT EXISTS admin_logs (LIKE public.admin_logs INCLUDING ALL);

INSERT INTO public.identity_users(id,provider,subject,name,role) VALUES
  ('00000000-0000-4000-8000-00000000da01','github','dev:test-admin','테스트 관리자','user')
ON CONFLICT (id) DO NOTHING;

-- 기업 화면은 다른 조직과 공유하지 않는 빈 예시 기업에서 시작한다.
INSERT INTO public.organizations(id,name,contact)
VALUES ('00000000-0000-4000-8000-00000000da02','Sphinx 테스트 기업','demo@example.invalid')
ON CONFLICT (id) DO NOTHING;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.organizations WHERE id='00000000-0000-4000-8000-00000000da02'
                 AND name='Sphinx 테스트 기업' AND contact='demo@example.invalid')
     OR NOT EXISTS (SELECT 1 FROM public.identity_users WHERE id='00000000-0000-4000-8000-00000000da01'
                    AND provider='github' AND subject='dev:test-admin' AND role='user') THEN
    RAISE EXCEPTION 'Unexpected test account or organization';
  END IF;
END $$;
INSERT INTO public.memberships(user_id,organization_id)
VALUES ('00000000-0000-4000-8000-00000000da01','00000000-0000-4000-8000-00000000da02')
ON CONFLICT DO NOTHING;

INSERT INTO identity_users(id,provider,subject,name,role) VALUES
  ('00000000-0000-4000-8000-00000000da01','github','dev:test-admin','테스트 관리자','admin'),
  ('00000000-0000-4000-8000-00000000da11','github','demo:reviewer','한지유','user'),
  ('00000000-0000-4000-8000-00000000da12','google','demo:author','문태현','user'),
  ('00000000-0000-4000-8000-00000000da13','github','demo:member','유해진','user')
ON CONFLICT (id) DO NOTHING;
INSERT INTO organizations(id,name,contact) VALUES
  ('00000000-0000-4000-8000-00000000da02','Sphinx 테스트 기업','demo@example.invalid')
ON CONFLICT (id) DO NOTHING;
INSERT INTO memberships(user_id,organization_id) VALUES
  ('00000000-0000-4000-8000-00000000da11','00000000-0000-4000-8000-00000000da02')
ON CONFLICT DO NOTHING;
INSERT INTO exams(id,organization_id,name,problem_id,problem_title,time_limit_minutes,
                  is_proctored,starts_on,ends_on,weights,retention_days)
VALUES ('00000000-0000-4000-8000-00000000da21','00000000-0000-4000-8000-00000000da02',
        '하반기 공개 채용 예시','1003','중복 주문을 걸러 매출 집계하기',90,false,
        current_date - 1,current_date + 30,'{"설계":20,"결과물":20,"리소스 활용":10,"이해도":15,"검증":20,"소통":15}',90)
ON CONFLICT (id) DO NOTHING;
INSERT INTO exam_invites(id,exam_id,token,applicant_name)
VALUES ('00000000-0000-4000-8000-00000000da31','00000000-0000-4000-8000-00000000da21',
        gen_random_uuid()::text,'예시 지원자')
ON CONFLICT (id) DO NOTHING;
INSERT INTO authored_problems(id,author_id,state,requested_at,content)
VALUES ('00000000-0000-4000-8000-00000000da41','00000000-0000-4000-8000-00000000da12',
        'waiting',date_trunc('milliseconds',now()),
        '{"title":"구내식당 점심 수요 예측","client":"구내식당 영양사","scene":"지난달 급식 기록으로 다음 주 식수를 정해야 합니다.","request":"요일별 점심 식수를 예측하고 산출 근거를 정리해 주세요.","timeLimitMinutes":90,"difficulty":"보통","conditions":[{"id":1,"topic":"휴일","answer":"공휴일에는 식당을 열지 않습니다."}],"starterFiles":[],"hiddenFiles":[{"kind":"data","path":"hidden/meals.csv","description":""},{"kind":"correct","path":"examples/correct/forecast.js","description":""},{"kind":"wrong","path":"examples/wrong/forecast.js","description":""}]}')
ON CONFLICT (id) DO NOTHING;

-- 실제 회원이 관리자가 되거나 다른 기업에 연결되면 테스트 진입을 즉시 차단한다.
CREATE OR REPLACE VIEW enabled AS
SELECT u.id FROM public.identity_users u
JOIN identity_users d USING(id,provider,subject)
WHERE u.id='00000000-0000-4000-8000-00000000da01' AND u.provider='github'
  AND u.subject='dev:test-admin' AND u.role='user' AND d.role='admin'
  AND NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.user_id=u.id
                  AND m.organization_id <> '00000000-0000-4000-8000-00000000da02')
  AND NOT EXISTS (SELECT 1 FROM public.identity_suspensions s WHERE s.user_id=u.id AND s.effective_at<=now());

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM enabled) THEN RAISE EXCEPTION 'Test account is not isolated'; END IF;
END $$;

GRANT USAGE ON SCHEMA sphinx_demo_admin TO sphinx_dev_api,sphinx_dev_web;
GRANT SELECT ON enabled TO sphinx_dev_api,sphinx_dev_web;
GRANT SELECT ON identity_users,exams,exam_invites TO sphinx_dev_api;
GRANT SELECT,INSERT,DELETE ON identity_suspensions,memberships TO sphinx_dev_api;
GRANT SELECT,INSERT,UPDATE ON organizations TO sphinx_dev_api;
GRANT SELECT,UPDATE(state,decided_at,notes) ON authored_problems TO sphinx_dev_api;
GRANT INSERT ON admin_logs TO sphinx_dev_api;
COMMIT;
