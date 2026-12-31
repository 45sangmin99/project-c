-- 기존 Sphinx DB 안에서만 설치한다. 실서비스 테이블의 열이나 원본은 변경하지 않는다.

CREATE TABLE IF NOT EXISTS rastra_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 revision integer NOT NULL DEFAULT 1,
 automatic boolean NOT NULL DEFAULT false,
 publishing boolean NOT NULL DEFAULT false,
 stopped boolean NOT NULL DEFAULT false,
 daily_jobs integer NOT NULL DEFAULT 12, daily_calls integer NOT NULL DEFAULT 45,
 daily_tokens integer NOT NULL DEFAULT 420000, daily_publications integer NOT NULL DEFAULT 3,
 validated text[] NOT NULL DEFAULT '{}',
 updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO rastra_settings(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS rastra_health (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 last_seen timestamptz, ready boolean DEFAULT false, fault text, indexed integer DEFAULT 0
);
INSERT INTO rastra_health(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS rastra_permissions (
 version_id uuid PRIMARY KEY REFERENCES public.problem_versions(id),
 evidence text NOT NULL CHECK(length(trim(evidence))>=8),
 reuse boolean NOT NULL DEFAULT false, external_ai boolean NOT NULL DEFAULT false,
 granted_at timestamptz DEFAULT now(), revoked_at timestamptz
);
-- 공개 승인과 외부 모델 이용 허가를 분리한다. 원본의 숨김 채점 자료는 조회하지 않는다.
CREATE OR REPLACE VIEW rastra_catalog AS
 SELECT p.id, v.id AS version, p.listed, p.source, v.title, v.request, v.duration_seconds,
 CASE WHEN v.rights='serve' THEN coalesce(v.details->>'scene','') ELSE '' END AS scene,
 coalesce(v.details->>'rastraKind','') AS kind,
 coalesce((SELECT string_agg(f.sha256,',' ORDER BY f.path) FROM public.problem_files f
 WHERE f.version_id=v.id AND f.kind='starter'),'') AS files,
 coalesce(p.listed AND v.state='PUBLISHED' AND p.current_version_id=v.id AND
 v.rights='serve' AND p.source='회원 출제' AND a.reuse AND a.external_ai AND a.revoked_at IS NULL,false) AS eligible
 FROM public.problems p JOIN public.problem_versions v ON v.problem_id=p.id
 LEFT JOIN rastra_permissions a ON a.version_id=v.id
 WHERE v.id=p.current_version_id OR (v.state='PREPARING' AND p.id NOT LIKE 'rastra-%');
CREATE OR REPLACE VIEW rastra_snapshot AS
 SELECT md5(coalesce(string_agg(version::text||listed::text||eligible::text,',' ORDER BY version),'')) AS stamp FROM rastra_catalog;
CREATE TABLE IF NOT EXISTS rastra_sources (
 version uuid PRIMARY KEY, problem text NOT NULL, state text NOT NULL, report jsonb NOT NULL,
 batch uuid, checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS rastra_source_used ON rastra_sources(problem) WHERE batch IS NOT NULL;
CREATE TABLE IF NOT EXISTS rastra_jobs (
 id uuid PRIMARY KEY, actor uuid NOT NULL, batch uuid, slot smallint, parent uuid UNIQUE REFERENCES rastra_jobs(id),
 revision integer NOT NULL DEFAULT 1, config integer NOT NULL, input jsonb NOT NULL,
 versions uuid[] NOT NULL DEFAULT '{}', state text NOT NULL DEFAULT 'QUEUED',
 lease uuid, expires_at timestamptz, error text, draft jsonb, report jsonb,
 package jsonb, fingerprint text, snapshot text, publication uuid UNIQUE, manual boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(batch,slot), CHECK(state IN ('QUEUED','RUNNING','REVIEW','FAILED','HOLD','PASSED','READY','PREPARING','PUBLISHED','SUPERSEDED'))
);
CREATE UNIQUE INDEX IF NOT EXISTS rastra_unique_public ON rastra_jobs(fingerprint)
 WHERE state IN ('READY','PREPARING','PUBLISHED');
CREATE INDEX IF NOT EXISTS rastra_waiting ON rastra_jobs(state,created_at);
CREATE TABLE IF NOT EXISTS rastra_calls (
 id uuid PRIMARY KEY, job uuid NOT NULL, stage text NOT NULL, model text NOT NULL,
 started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz, tokens integer NOT NULL, status text NOT NULL
);
CREATE INDEX IF NOT EXISTS rastra_call_date ON rastra_calls(started_at);
CREATE TABLE IF NOT EXISTS rastra_changes (
 id uuid PRIMARY KEY, actor uuid NOT NULL, action text NOT NULL, target uuid, payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON rastra_settings,rastra_health,rastra_catalog,rastra_snapshot,rastra_sources,rastra_jobs,rastra_calls TO sphinx_api;
GRANT INSERT,UPDATE ON rastra_jobs TO sphinx_api;
GRANT UPDATE ON rastra_health TO sphinx_api;
GRANT INSERT,UPDATE ON rastra_sources,rastra_calls TO sphinx_api;
GRANT UPDATE ON rastra_settings TO sphinx_api;
GRANT SELECT,INSERT ON rastra_changes TO sphinx_api;
