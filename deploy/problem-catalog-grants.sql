-- 0019 적용 후 dev API 역할에만 부여한다. 기존 회원·운영자·출제 자료 권한은 유지한다.
-- DB 소유자 또는 이관 역할에서 실행한다.
GRANT SELECT, INSERT, UPDATE (listed, current_version_id) ON public.problems TO sphinx_api;
GRANT SELECT, INSERT, UPDATE (state, materials_key, failure, lease, lease_until, published_at) ON public.problem_versions TO sphinx_api;
GRANT SELECT (version_id, conditions), INSERT ON public.problem_version_secrets TO sphinx_api;
GRANT SELECT, INSERT, UPDATE (verified_at) ON public.problem_uploads TO sphinx_api;
GRANT SELECT, INSERT ON public.problem_revisions, public.problem_files, public.problem_ratings TO sphinx_api;
GRANT INSERT ON public.problem_publication_actions TO sphinx_api;
