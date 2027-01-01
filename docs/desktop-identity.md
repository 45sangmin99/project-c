# Sphinx 로그인과 개인 풀이 저장

**배포한 서버의 기본값은 데모 모드다.** `npm run dev`로 켠 로컬 서버는 키 없이도 로그인이 켜지고, [개발용 계정](#로컬에서-로그인하기)을 쓸 수 있다. 기업 시험은 PostgreSQL이 있어야 한다. 배포 서버에 `/etc/project-c/web.env`가 없으면 웹은 SQLite를 쓴다. [배포 서비스](../deploy/README.md)가 갱신된 서버에서만 전용 SQLite 볼륨이 연결된다. 인증 제공자는 별도 설정이 필요하다. 로그인하지 않은 데모의 연습 기록은 브라우저에 남는다.

## 서버 설정

웹 런타임에서만 아래 값을 읽는다. 비밀값은 배포 환경의 비밀 저장소로 관리한다. Git, 빌드 인자, 이미지, 로그, `NEXT_PUBLIC_*`에 넣지 않는다.

| 변수 | 용도 |
| --- | --- |
| `AUTH_ENABLED` | 정확히 `true`일 때만 활성화 |
| `AUTH_URL` | 브라우저에서 보는 HTTPS 원점. 경로 없이 지정한다. 로컬 루프백에서만 HTTP 허용 |
| `SPHINX_SQLITE_PATH` | PlayGround 전용 SQLite 파일 절대 경로. 배포 시 전용 영구 볼륨의 `/var/lib/sphinx/sphinx.sqlite`를 지정한다. |
| `DATABASE_URL` | SQLite 경로를 설정하지 않았을 때 사용하는 웹 전용 PostgreSQL 연결 URL. 운영 TLS 설정은 아래 참고 |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google 웹 애플리케이션의 클라이언트 설정 |
| `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` | GitHub OAuth App의 클라이언트 설정 |
| `AUTH_JWT_PRIVATE_KEY` | 액세스 토큰에 서명하는 P-256 개인 키. `node deploy/create-auth-key.mjs`가 출력한 JWK 한 줄 |
| `API_ORIGIN` | 웹 서버가 시험과 초대를 읽을 API 주소. 로컬 기본값은 `http://127.0.0.1:4000` |

API 서버는 `WEB_ORIGIN`(로컬 기본값 `http://127.0.0.1:3000`)의 `/api/auth/jwks`에서 공개 키를 받아 토큰을 확인한다. 개인 키는 웹에만 둔다.

한 제공자만 설정해도 된다. 각 제공자 콘솔에 `AUTH_URL` 뒤에 각각 `/api/auth/callback/google`, `/api/auth/callback/github`를 붙인 주소를 정확히 등록한다. 필수 설정이 없거나 완성된 제공자가 없으면 데모 화면을 유지하고 개인 저장 API는 거부한다.

## 로그인과 저장 흐름

- `/login`에서 같은 출처의 `POST /api/auth/login/{provider}`로 시작한다. [Google](https://developers.google.com/identity/openid-connect/openid-connect)과 [GitHub](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)는 state와 PKCE를 사용한다. 로그인 준비 쿠키는 10분간 유효하다. Google ID 토큰은 서명과 발급자, 대상, nonce를 확인한다.
- 제공자와 고유 사용자 번호의 조합으로 계정을 찾는다. 이메일로 계정을 합치지 않는다. 제공자 토큰은 로그인 처리 후 저장하지 않는다. AI 도구의 개인 로그인과 Sphinx 로그인은 독립적이다.
- 로그인하면 두 쿠키를 쓴다. HTTPS에서는 모두 `Secure`, `HttpOnly`, `SameSite=Lax`다.

    | 쿠키 | 수명 | 내용 |
    | --- | --- | --- |
    | `session` | 14일 | 리프레시 토큰. 임의의 값이고 `identity_sessions`에는 해시만 저장한다 |
    | `access` | 15분 | ES256으로 서명한 JWT. 회원 ID와 이름만 넣는다. 웹과 API는 이 토큰만 보고 DB를 읽지 않는다 |

- 액세스 토큰은 [proxy.ts](../apps/web/src/proxy.ts) 한 곳에서만 만든다. 화면이나 API로 가는 요청의 토큰이 만료됐으면 리프레시 토큰을 DB에서 확인하고, 새 토큰을 그 요청부터 쓴다. 여러 탭이 동시에 요청해도 서로 로그아웃시키지 않도록 리프레시 토큰은 쓸 때마다 바꾸지 않는다.
- `POST /api/auth/logout`은 리프레시 토큰을 폐기하고 쿠키를 지운다. **밖으로 새어 나간 액세스 토큰은 로그아웃한 뒤에도 최대 15분 동안 쓸 수 있다.**
- `/api/attempt`는 로그인한 소유자의 초안과 제출물만 읽고 쓴다. 값은 최대 2 MiB다. 파일과 대화 내용은 저장 대상이므로 개인 키나 토큰을 붙여 넣지 않는다. 계정 파일 일부를 차단해도 자유 입력 내용 전체에서 비밀을 찾아내지는 못한다.

## 시험과 연결

- 문제 목록과 초대 화면은 누구나 본다. 응시 준비와 풀이 화면은 로그인을 요구하고, 로그인하면 원래 주소로 돌아온다. 로그인을 켜지 않은 서버에서는 연습을 막지 않는다.
- 초대는 처음 동의한 계정에 묶인다(`exam_invites.user_id`). 다른 계정은 403으로 거절한다. 동의한 항목과 안내의 버전은 `exam_consents`에 남는다. 안내 문구를 바꾸면 `packages/contracts`의 `CONSENT_NOTICE_VERSION`도 바꾼다.
- 감독을 시작하면 초대는 진행 중이 되고, 끝내면 완료가 되어 다시 쓸 수 없다. 시작하고 끝내지 않은 시험은 같은 계정으로 이어서 볼 수 있다.
- 감독 쿠키는 영상과 사건을 올리고 상태를 확인하는 데만 쓴다. 시작, 기록 보기, 삭제에는 로그인도 필요하다. 그래서 시험 중에 로그인이 풀려도 녹화는 이어지고, 같은 컴퓨터를 쓰는 다음 사람은 기록을 볼 수 없다.
- 기업의 담당자는 `memberships`로 구별한다. 속한 기업의 시험, 영상, 현황만 볼 수 있고, 다른 기업의 것은 있는지도 알리지 않고 404로 답한다. 소속은 요청마다 DB에서 확인하므로 담당자에서 빼면 다음 요청부터 막힌다. 이미 열어 둔 현황판은 최대 30분 뒤에 끊긴다.
- 서비스 관리자는 `identity_users.role`로 구별하고 `/operator` 화면을 연다. 역할은 토큰에 넣지 않고 화면을 열거나 운영 API를 부를 때마다 DB에서 확인한다. 관리자가 아니면 404로 답한다. 관리자는 `add-admin`과 `remove-admin` 명령으로만 정하며, 웹과 API의 DB 계정에는 이 컬럼을 쓸 권한을 주지 않는다.
- 관리자는 회원과 기업을 보고, 기업을 등록하고, 담당자를 넣고 빼고, 출제한 문제를 승인하거나 돌려보내고, 회원의 이용을 정지한다. 바꾼 사람과 내용은 `admin_logs`에 남는다. 기업을 지우는 기능은 없다.
- 정지한 회원(`identity_suspensions`)은 로그인을 연장할 수 없어 최대 15분 안에 로그아웃되고, 다시 로그인할 수도 없다. 기업 시험에 응시하고 있으면 제한 시간에 30분을 더한 때부터 적용한다. 관리자는 정지할 수 없다. 로그인할 때마다 이 테이블을 읽으므로 **웹 계정에 읽기 권한이 없으면 아무도 로그인할 수 없다.**
- 관리자라도 기업의 지원자는 볼 수 없다. 현황 화면에는 응시한 수만 나온다. 지원자는 그 기업의 구성원이 본다고 안내받고 동의했기 때문이다.
- 로그인한 회원은 누구나 문제를 출제하고 자기 문제만 본다. 승인된 문제도 아직 문제 목록에는 나오지 않는다. 파일은 이름만 저장하고, 채점기와 AI 고객으로 확인하지 않는다.

## 로컬에서 로그인하기

```sh
npm run db:up
npm run db:migrate
npm run operate -- sample --dev   # 예시 기업과 시험을 넣고 응시 링크를 보여 준다
npm run dev:api
npm run dev
```

`/login`에서 개발용 지원자, 담당자, 관리자로 들어간다. 이 버튼과 주소는 `next build`로 만든 서버에는 없다. 서명 키는 `apps/web/.local/auth-key.json`에 저절로 만들어진다.

개발 서버는 `localhost`의 실행 포트를 자동으로 사용한다. 웹이 3031번 포트라면 `apps/api/.env.local`에 `WEB_ORIGIN=http://localhost:3031`을 지정하고 API를 다시 시작한다. 다른 호스트나 휴대폰 확인용 임시 주소를 쓰면 웹의 `AUTH_URL`에도 브라우저에서 보는 주소를 넣는다. 임시 주소를 켠 동안에는 주소를 아는 사람이 개발용 계정으로 들어올 수 있다.

운영자 명령은 `npm run operate`로 본다. 관리자(`add-admin`, `remove-admin`)는 여기서만 정한다. 담당자(`add-reviewer`, `remove-reviewer`)도 넣고 빼거나 초대를 더할 수 있다(`add-invite`). 배포 서버에서는 API 이미지의 `node packages/database/dist/operate.js`로 실행한다. `--dev`는 배포 서버에서 쓰지 않는다.

## PlayGround 저장소와 전환

Node 24 내장 SQLite를 단일 웹 서버에서 사용한다. 웹 서버의 DB 연결은 OAuth 설정 없이도 `GET /api/storage/health`로 검사할 수 있다. 준비되면 200과 `ok`, 경로 미설정 시 404, 열기나 스키마 검증 실패 시 503이다. 이 경로에서 데이터베이스 내용과 서버 경로를 반환하지 않는다. 배포 전 시험용 DB와 실행 중인 웹의 영구 DB는 분리한다. Docker 볼륨은 컨테이너 교체에 대비한 저장 공간이다. 호스트 분실에 대비해 별도 백업과 복구 검증이 필요하다.

서버를 여러 대로 늘리기 전 PostgreSQL에 스키마를 준비한다. 쓰기를 멈추고 SQLite의 일관된 백업을 만든 뒤 별도 테스트 DB에 사용자와 풀이를 옮겨 사용자 UUID와 제출 시각, 답안 수, 계정 간 격리를 대조한다. 세션은 이관하지 않고 재로그인한다. 검증 후 SQLite 마운트와 경로 설정을 제거하고 사설망의 PostgreSQL URL을 주입한다. 자동 변환은 제공하지 않는다. 환경 변수를 바꾸는 것만으로 기존 데이터가 이동하지 않는다.

## PostgreSQL 준비

인증과 개인 풀이 저장은 Next.js 서버가 담당한다. 웹의 DB 풀은 프로세스당 최대 5개 연결을 사용한다. 기업 평가는 웹에서 NestJS API를 거쳐 저장한다. 운영 DB는 사설망에 두고 웹, API, 마이그레이션 실행 주체에만 접속을 허용한다.

1. PostgreSQL 17에서 별도 마이그레이션 계정으로 `DATABASE_URL`을 지정하고 저장소 루트에서 `npm run db:migrate`를 한 번 실행한다. 앱 시작 시 자동 적용하지 않는다.
2. 소유권이나 관리자 역할이 없는 웹 전용 계정에 필요한 권한을 부여한다. 아래는 DB가 `project_c`이고 역할이 `sphinx_web`인 경우다. 다른 역할과 `PUBLIC`에서 상속한 권한도 [PostgreSQL 권한 문서](https://www.postgresql.org/docs/17/sql-grant.html)에 따라 확인한다.

```sql
GRANT CONNECT ON DATABASE project_c TO sphinx_web;
GRANT USAGE ON SCHEMA public TO sphinx_web;
GRANT SELECT, INSERT (provider, subject, name), UPDATE (name) ON public.identity_users TO sphinx_web;
GRANT SELECT, INSERT, DELETE ON public.identity_sessions TO sphinx_web;
GRANT SELECT (user_id, effective_at) ON public.identity_suspensions TO sphinx_web;
GRANT SELECT, INSERT, UPDATE (value, state, updated_at)
  ON public.attempt_snapshots TO sphinx_web;
```

   API 계정이 `sphinx_api`인 경우 기본 권한은 다음과 같다. 회원은 정한 컬럼만 읽고 역할은 바꿀 수 없다. 기업과 담당자는 운영 화면에서 바꾸고, 그 기록(`admin_logs`)은 더하기만 한다. 담당자가 감독 기록을 본 내역(`proctoring_access_logs`)도 더하기만 하며, 확인하거나 2년이 지난 것을 지울 때는 마이그레이션 계정을 쓴다. 기업 평가 발행과 응시에는 [기업 평가용 권한](#기업-평가와-rds)도 적용한다.

```sql
GRANT CONNECT ON DATABASE project_c TO sphinx_api;
GRANT USAGE ON SCHEMA public TO sphinx_api;
GRANT SELECT ON public.organizations, public.memberships, public.exams TO sphinx_api;
GRANT SELECT (id, provider, name, role, created_at) ON public.identity_users TO sphinx_api;
GRANT INSERT, UPDATE (name, contact) ON public.organizations TO sphinx_api;
GRANT INSERT, DELETE ON public.memberships TO sphinx_api;
GRANT SELECT, INSERT, DELETE ON public.identity_suspensions TO sphinx_api;
GRANT INSERT ON public.admin_logs TO sphinx_api;
GRANT SELECT, INSERT, DELETE,
  UPDATE (content, state, notes, requested_at, decided_at, saved_at)
  ON public.authored_problems TO sphinx_api;
GRANT SELECT, UPDATE (user_id, claimed_at, state, started_at, finished_at, withdrawn_at)
  ON public.exam_invites TO sphinx_api;
GRANT SELECT, INSERT ON public.exam_consents TO sphinx_api;
GRANT SELECT, DELETE ON public.attempt_snapshots TO sphinx_api;
GRANT SELECT, INSERT, UPDATE (checked_on, checks, end_score, evidence, is_achieved, closed_at)
  ON public.practice_goals TO sphinx_api;
GRANT SELECT ON public.tags, public.problem_tags, public.problem_traits TO sphinx_api;
GRANT INSERT ON public.proctoring_access_logs TO sphinx_api;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.proctoring_sessions, public.proctoring_phones, public.proctoring_segments,
     public.proctoring_events, public.proctoring_verdicts, public.proctoring_photos,
     public.proctoring_statuses TO sphinx_api;
```

3. RDS에서는 [AWS가 제공하는 CA 번들](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html)을 읽기 전용으로 제공한다. DB 호스트에 RDS 엔드포인트 이름을 쓰고 [연결 URL](https://node-postgres.com/features/ssl)에 `sslmode=verify-full&sslrootcert=/etc/ssl/rds.pem`을 지정한다. 웹, API, 마이그레이션 모두 배포 이미지에 포함된 서울 리전 인증서로 인증서 체인과 호스트 이름을 검증한다.
4. 테스트 DB에서 올바른 인증서로 연결하고 `SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid();` 결과가 참인지 확인한다. 잘못된 CA나 호스트 이름으로는 연결이 거절되어야 한다.

## 기업 평가와 RDS

웹의 `API_ORIGIN`은 빌드와 실행 시 모두 `http://api:4000`이다. 웹은 로그인 세션을 확인하고 담당자 또는 응시자의 액세스 쿠키를 API에 전달한다. [web.env](../deploy/web.env.example)와 [api.env](../deploy/api.env.example)의 `DATABASE_URL`은 같은 RDS 엔드포인트와 DB 이름, 서로 다른 계정을 쓴다. 기업 평가용 DB 주소를 따로 두지 않는다.

기존 운영 DB에서는 [배포 절차](../deploy/README.md#시험-감독-api)에 따라 `packages/database/migrations`의 마지막 파일이 포함된 API 이미지로 다음 명령을 실행한다. `/etc/project-c/migrate.env`에는 마이그레이션 계정의 `DATABASE_URL`만 넣는다. `sphinx_api`는 실제 `api.env`의 DB 계정 이름으로 바꾼다.

```sh
sudo docker run --rm --env-file /etc/project-c/migrate.env \
  -e API_DB_ROLE=sphinx_api project-c-dev-api:<커밋 SHA> \
  node packages/database/dist/migrate.js
```

- `API_DB_ROLE`을 지정하면 마이그레이션 후 [기업 시험 권한](../packages/database/src/assessment-access.ts)을 부여한다. `0016_consent_withdrawal`부터는 동의 철회, 풀이 삭제, 열람 기록에 쓰는 권한도 여기에 있어, 지정하지 않으면 새 버전의 배포 검사가 실패한다. 이미 테이블이 있는 DB에서도 재실행할 수 있다. 생략하면 스키마만 적용한다. 앱 실행 계정에는 테이블을 만들거나 권한을 부여할 권한이 필요 없다.
- 평가 발행에는 시험과 초대를 추가할 권한이 필요하다. 담당자 자격을 확인하는 동안 행을 잠그기 위해 `memberships.created_at`에만 수정 권한을 준다. 평가 설계와 응시 기록은 필요한 컬럼만 수정하고, 검토 이력은 조회와 추가만 허용한다.
- 새 API로 교체하기 전에 `GET /api/health/ready`가 200을 반환해야 한다. 테이블이나 권한이 빠지면 503을 반환한다. 이전 버전이 서비스 중이면 마이그레이션 후 새 버전의 배포 검사를 다시 실행한다.

## 배포 전 확인

기존 임시 검사·실서비스·복구 컨테이너가 같은 런타임 설정과 인증서를 유지하도록 배포 환경을 별도로 준비해야 한다. 프록시에서 로그인 콜백의 쿼리 문자열과 쿠키를 로그에서 제외하고, 풀이 저장 요청은 JSON 포장을 포함해 2 MiB + 1 KiB까지 통과시킨다.

`/health.txt`와 `/version.txt`는 웹 배포만 확인한다. `GET /api/auth/status`에서 제공자 목록을 확인한 뒤 실제 로그인, 새로고침, 초안 저장, 다른 계정의 접근 거부, 로그아웃 후 세션 폐기를 따로 검증한다.

## 개인 작업 환경 연결

현재 dev 어댑터는 미리 격리한 개인 환경을 세 명까지 연결한다. 빈 ECS 클러스터는 터미널을 실행하지 않는다. 웹을 배포해도 태스크를 자동으로 시작하거나 종료하지 않는다.

1. [개인 게이트웨이와 실행기](../infra/desktop-agent/README.md)를 사용자별로 분리한다. 서명 키는 32바이트 이상의 무작위 값을 base64url로 인코딩한 문자열을 사용한다. 사용자와 환경이 바뀌면 교체한다.
2. 운영자가 `identity_users.id`를 조회한다. 게이트웨이의 `SPHINX_OWNER`는 UTF-8 문자열 `sphinx:desktop:` 뒤에 해당 UUID를 붙여 계산한 SHA-256의 소문자 16진수다. `SPHINX_SITE`는 웹의 `AUTH_URL`과 같은 HTTPS 원점이다.
3. 웹 서버의 비밀 설정 `SPHINX_DESKTOP_BINDINGS`에는 이 UUID를 키로 가진 JSON 객체를 지정한다. 각 값의 `origin`은 경로 없는 전용 HTTPS 원점, `key`는 해당 게이트웨이에만 넣은 `SPHINX_DESKTOP_KEY`와 동일한 문자열, `providers`는 설치와 로그인을 확인한 도구 배열이다. 허용 이름은 `codex`, `claude`, `antigravity`이다. 사용자 간 키나 원점이 중복되면 연결이 비활성화된다.
4. 웹 서버는 HTTPS의 `/files`를, 브라우저는 WSS의 `/terminal`을 사용한다. 웹은 현재 로그인과 등록 정보를 대조한 뒤 30초 이내 한 번 사용할 수 있는 티켓을 발급한다. 터미널은 20초마다 새 티켓을 요청한다. 티켓, HTTP 본문, 터미널 출력은 로그에 남기지 않는다.
5. 사용자는 프로필의 **AI 도구 연결**에서 처음 한 번 본인 도구의 승인을 마친다. 브라우저 창을 닫는 것과 계정 연결 해제는 별개다. 재접속 시 개인 홈을 다시 연결해야 하며 공급자가 인증을 만료하면 재승인이 필요하다. 로그인 정보나 키를 직접 입력하는 Sphinx 양식은 없다.

## 풀이와 복구

- 풀이 화면에서 Codex 또는 Claude 창을 열어 도구를 시작한다. Google Antigravity가 허용된 경우 Codex 창에서 함께 고를 수 있다. 실행 시 편집기와 문제 자료의 사본을 보낸다. 공식 CLI와 주고받은 원문은 제출물에 포함하지 않는다.
- 원격 작업 중 새로고침하면 같은 시도 폴더에서 새 CLI 프로세스를 실행한다. 이전 프로세스의 대화 복원은 보장하지 않는다. **종료하고 파일 반영**은 편집 가능한 파일과 새 텍스트 파일을 수집한다. 같은 파일을 양쪽에서 바꾸면 덮어쓰지 않고 중단한다. 원격 삭제는 편집기로 전파하지 않는다.
- 파일 전송은 UTF-8 텍스트 300개, JSON 본문 1.5 MiB까지다. 숨김 파일과 개인 키는 제외한다. 공개 문제에 포함된 읽기 전용 `.env.example`을 시작 자료로만 허용한다. 자동 생성한 바이너리와 권한이 제한된 파일은 전송 전에 정리해야 한다.
- 제출 저장에 실패하면 현재 시도 폴더를 유지한다. 초안 또는 제출 파일을 저장한 뒤에만 해당 폴더를 정리한다. 정리 실패는 별도 안내한다. 계정 전용 홈을 기한 없이 방치하거나 다른 사용자에게 재배정하지 않는다.
