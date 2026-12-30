-- 운영 DB 밖으로 전달할 수 있는 현재 공개판만 조회하는 수동 내보내기 경계.
-- 사용자/리뷰/비공개 평가 조건/원저자/내부 원고/업로드 경로를 노출하지 않는다.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
 IF current_database()<>'sphinx_prod' THEN RAISE EXCEPTION 'Only sphinx_prod'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS sphinx_publish;
REVOKE ALL ON SCHEMA sphinx_publish FROM PUBLIC;
CREATE OR REPLACE VIEW sphinx_publish.current_problems WITH (security_barrier) AS
SELECT p.id,p.position,v.id AS version_id,v.number,v.title,v.client,v.job,v.audience,
       v.difficulty,v.request,v.duration_seconds,v.submission_limit,v.source_url,v.published_at,
       jsonb_strip_nulls(jsonb_build_object(
          'keywords',v.details->'keywords',
          'implementation',v.details->'implementation',
          'deliverables',v.details->'deliverables',
          'hasFollowUp',v.details->'hasFollowUp',
          'sections',v.details->'sections','statement',v.details->'statement',
          'scene',v.details->'scene','acceptFiles',v.details->'acceptFiles')) AS details,
       v.materials_key
FROM public.problems p JOIN public.problem_versions v
  ON v.id=p.current_version_id AND v.problem_id=p.id
WHERE p.listed AND v.state='PUBLISHED' AND v.rights='serve'
  AND (v.materials_key IS NULL OR
       (v.materials_key LIKE 'practice-materials/'||p.id||'/%' AND
        v.materials_key ~ '^practice-materials/[A-Za-z0-9_-]+/v[1-9][0-9]*/[A-Za-z0-9_-]+\.json$'));
GRANT USAGE ON SCHEMA sphinx_publish TO sphinx_prod_publish;
GRANT SELECT ON sphinx_publish.current_problems TO sphinx_prod_publish;
COMMIT;
