# Sphinx 로그인과 개인 풀이 저장

**기본값은 데모 모드다.** PlayGround에서는 SQLite를 사용하고, 정식 환경에서는 PostgreSQL로 전환할 수 있다. [배포 서비스](../deploy/README.md)가 갱신된 서버에서만 전용 SQLite 볼륨이 연결된다. 인증 제공자는 별도 설정이 필요하다. 로그인하지 않은 데모의 연습 기록은 브라우저에 남는다.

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

한 제공자만 설정해도 된다. 각 제공자 콘솔에 `AUTH_URL` 뒤에 각각 `/api/auth/callback/google`, `/api/auth/callback/github`를 붙인 주소를 정확히 등록한다. 필수 설정이 없거나 완성된 제공자가 없으면 데모 화면을 유지하고 개인 저장 API는 거부한다.

## 로그인과 저장 흐름

- `/login`에서 같은 출처의 `POST /api/auth/login/{provider}`로 시작한다. [Google](https://developers.google.com/identity/openid-connect/openid-connect)과 [GitHub](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)는 state와 PKCE를 사용한다. 로그인 준비 쿠키는 10분간 유효하다. Google ID 토큰은 서명과 발급자, 대상, nonce를 확인한다.
- 제공자와 고유 사용자 번호의 조합으로 계정을 찾는다. 이메일로 계정을 합치지 않는다. 제공자 토큰은 로그인 처리 후 저장하지 않는다. AI 도구의 개인 로그인과 Sphinx 로그인은 독립적이다.
- 웹 세션은 4시간 후 만료한다. HTTPS에서는 `Secure`, `HttpOnly`, `SameSite=Lax` 쿠키에 임의 세션 값을 보관하고 DB에는 해시만 저장한다. `POST /api/auth/logout`은 세션을 폐기하고 쿠키를 지운다.
- `/api/attempt`는 로그인한 소유자의 초안과 제출물만 읽고 쓴다. 값은 최대 2 MiB다. 파일과 대화 내용은 저장 대상이므로 개인 키나 토큰을 붙여 넣지 않는다. 계정 파일 일부를 차단해도 자유 입력 내용 전체에서 비밀을 찾아내지는 못한다.

## PlayGround 저장소와 전환

Node 24 내장 SQLite를 단일 웹 서버에서 사용한다. 웹 서버의 DB 연결은 OAuth 설정 없이도 `GET /api/storage/health`로 검사할 수 있다. 준비되면 200과 `ok`, 경로 미설정 시 404, 열기나 스키마 검증 실패 시 503이다. 이 경로에서 데이터베이스 내용과 서버 경로를 반환하지 않는다. 배포 전 시험용 DB와 실행 중인 웹의 영구 DB는 분리한다. Docker 볼륨은 컨테이너 교체에 대비한 저장 공간이다. 호스트 분실에 대비해 별도 백업과 복구 검증이 필요하다.

서버를 여러 대로 늘리기 전 PostgreSQL에 스키마를 준비한다. 쓰기를 멈추고 SQLite의 일관된 백업을 만든 뒤 별도 테스트 DB에 사용자와 풀이를 옮겨 사용자 UUID와 제출 시각, 답안 수, 계정 간 격리를 대조한다. 세션은 이관하지 않고 재로그인한다. 검증 후 SQLite 마운트와 경로 설정을 제거하고 사설망의 PostgreSQL URL을 주입한다. 자동 변환은 제공하지 않는다. 환경 변수를 바꾸는 것만으로 기존 데이터가 이동하지 않는다.

## PostgreSQL 준비

NestJS가 배포되지 않은 동안 인증과 풀이 저장은 Next.js 서버 전용 어댑터가 담당한다. DB 풀은 웹 프로세스당 최대 5개 연결을 사용한다. 운영 DB는 사설망에 두고 웹과 마이그레이션 실행 주체에만 접속을 허용한다.

1. PostgreSQL 17에서 별도 마이그레이션 계정으로 `DATABASE_URL`을 지정하고 저장소 루트에서 `npm run db:migrate`를 한 번 실행한다. 앱 시작 시 자동 적용하지 않는다.
2. 소유권이나 관리자 역할이 없는 웹 전용 계정에 필요한 권한을 부여한다. 아래는 DB가 `project_c`이고 역할이 `sphinx_web`인 경우다. 다른 역할과 `PUBLIC`에서 상속한 권한도 [PostgreSQL 권한 문서](https://www.postgresql.org/docs/17/sql-grant.html)에 따라 확인한다.

```sql
GRANT CONNECT ON DATABASE project_c TO sphinx_web;
GRANT USAGE ON SCHEMA public TO sphinx_web;
GRANT SELECT, INSERT, UPDATE (name) ON public.identity_users TO sphinx_web;
GRANT SELECT, INSERT, DELETE ON public.identity_sessions TO sphinx_web;
GRANT SELECT, INSERT, UPDATE (value, state, updated_at)
  ON public.attempt_snapshots TO sphinx_web;
```

3. RDS에서는 [AWS가 제공하는 CA 번들](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html)을 읽기 전용으로 제공한다. DB 호스트에 RDS 엔드포인트 이름을 쓰고 [연결 URL](https://node-postgres.com/features/ssl)에 `sslmode=verify-full&sslrootcert=/run/certs/rds-bundle.pem`을 지정한다. 실제 마운트 경로에 맞춘다. 웹과 마이그레이션 모두 인증서 체인과 호스트 이름을 검증해야 한다. 이 설정은 운영자가 지정해야 한다.
4. 테스트 DB에서 올바른 인증서로 연결하고 `SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid();` 결과가 참인지 확인한다. 잘못된 CA나 호스트 이름으로는 연결이 거절되어야 한다.

## 배포 전 확인

기존 임시 검사·실서비스·복구 컨테이너가 같은 런타임 설정과 인증서를 유지하도록 배포 환경을 별도로 준비해야 한다. 프록시에서 로그인 콜백의 쿼리 문자열과 쿠키를 로그에서 제외하고, 풀이 저장 요청은 JSON 포장을 포함해 2 MiB + 1 KiB까지 통과시킨다.

`/health.txt`와 `/version.txt`는 웹 배포만 확인한다. `GET /api/auth/status`에서 제공자 목록을 확인한 뒤 실제 로그인, 새로고침, 초안 저장, 다른 계정의 접근 거부, 로그아웃 후 세션 폐기를 따로 검증한다.

## 개인 작업 환경 연결

기본 설정은 **미리 배정한 개인 Linux를 최대 3명까지** 연결한다. 시험용 공용 중계에서는 별도 명단 파일로 최대 1,000명을 등록한다. 등록 인원과 검증된 동시 접속 수는 다르다. 웹 배포나 로그인만으로 ECS 작업이 시작되지는 않는다. [개인 게이트웨이와 실행기](../infra/desktop-agent/README.md)를 사용자별로 준비하고, 공용 경로를 쓰면 [사설 중계 운영 가이드](../infra/desktop-agent/relay.md)에 따라 별도 서버를 실행한다.

### 계정과 작업 등록

1. 웹 계정의 `identity_users.id`를 사용한다. 개인 게이트웨이의 `SPHINX_OWNER`는 UTF-8 문자열 `sphinx:desktop:` 뒤에 그 UUID를 붙여 계산한 SHA-256의 소문자 16진수다. `SPHINX_SITE`는 웹의 `AUTH_URL`과 동일한 HTTPS 원점이다.
2. 새 개인 작업마다 32바이트 이상의 무작위 값을 새로 생성해 base64url로 인코딩한다. 그 문자열을 개인 게이트웨이의 `SPHINX_DESKTOP_KEY`와 웹의 해당 사용자 `key`에 지정한다. 공용 중계 방식에서는 신뢰하는 중계 노드에도 동일한 등록 정보를 제공한다. 같은 사용자라도 새 작업에는 이전 키를 재사용하지 않는다.
3. 기본 설정 `SPHINX_DESKTOP_BINDINGS`는 사용자 UUID를 키로 하는 JSON 객체다. 각 값의 `providers`는 설치와 인증을 확인한 도구 이름 배열이다. 허용 이름은 `codex`, `claude`, `antigravity`다. 개인 게이트웨이의 `SPHINX_PROVIDERS`에도 같은 목록을 쉼표로 구분해 넣는다.

| 구분 | 사용자별 직접 연결 | 공용 중계 연결 |
| --- | --- | --- |
| 웹의 `SPHINX_RELAY_ORIGIN` | 환경 변수 제거 | 공개 ALB의 HTTPS 원점 |
| 웹의 사용자별 등록 필드 | `origin`, `key`, `providers` | `key`, `providers` |
| 개인 게이트웨이의 `SPHINX_RELAY_AGENT_ORIGIN` | 환경 변수 제거 | 사설 중계의 WSS 원점, 기본 포트 8443 |
| 중계 등록 정보 | 사용하지 않음 | 웹과 같은 등록 방식 및 명단 사용 |

시험 명단을 사용할 때는 웹과 모든 중계 노드에서 `SPHINX_DESKTOP_BINDINGS`를 제거하고 `SPHINX_RELAY_ROSTER_FILE`에 읽기 전용 JSON 파일의 절대 경로를 지정한다. 1~1,000명까지 각 UUID에 `key`와 `providers`만 등록한다. 웹에는 `SPHINX_RELAY_ORIGIN`도 지정한다. 명단 전체를 개인 작업에 넘기지 않는다. 개인 작업에는 본인 해시와 전용 키만 전달한다.

모든 원점은 경로와 끝 슬래시를 생략한다. 서명 키 중복, 직접 연결용 원점 중복, 두 방식의 등록 필드 혼용은 허용하지 않는다. 잘못된 중계 설정에서 직접 연결로 자동 전환하지 않는다. 웹의 `GET /api/desktop`은 현재 계정에 허용된 도구를 보여준다. 목록에 도구가 보여도 실제 작업의 등록과 CLI 로그인은 별도로 확인해야 한다.

### 사용과 재접속

로그인한 브라우저는 같은 출처의 `POST /api/desktop`으로 요청한다. 웹은 사용자와 작업을 대조해 30초짜리 일회용 티켓을 발급한다. 브라우저는 WSS `/terminal`에 연결하고 20초마다 새 티켓을 요청한다. 파일 요청은 웹 서버가 HTTPS `/files`로 전달한다. 티켓과 HTTP 본문, 터미널 원문을 로그에 남기지 않는다.

사용자는 프로필의 **AI 도구 연결**에서 공식 CLI의 본인 인증을 진행한다. Sphinx가 공급사 키나 비밀번호를 입력받지 않는다. 연결이 끊기면 새 티켓을 발급받아 터미널을 다시 연다. 이전 PTY를 이어서 사용하는 기능은 없다. 같은 계정의 개인 홈을 재연결해도 공급자가 인증을 만료하면 재승인이 필요하다. 창 닫기, Sphinx 로그아웃과 AI 도구의 계정 연결 해제는 별도 동작이다.

## 풀이와 복구

- 풀이 화면에서 Codex 또는 Claude 창을 열어 도구를 시작한다. Google Antigravity가 허용된 경우 Codex 창에서 함께 고를 수 있다. 실행 시 편집기와 문제 자료의 사본을 보낸다. 공식 CLI와 주고받은 원문은 제출물에 포함하지 않는다.
- 원격 작업 중 새로고침하면 같은 시도 폴더에서 새 CLI 프로세스를 실행한다. 이전 프로세스의 대화 복원은 보장하지 않는다. **종료하고 파일 반영**은 편집 가능한 파일과 새 텍스트 파일을 수집한다. 같은 파일을 양쪽에서 바꾸면 덮어쓰지 않고 중단한다. 원격 삭제는 편집기로 전파하지 않는다.
- 파일 전송은 UTF-8 텍스트 300개, JSON 본문 1.5 MiB까지다. 숨김 파일과 개인 키는 제외한다. 공개 문제에 포함된 읽기 전용 `.env.example`을 시작 자료로만 허용한다. 자동 생성한 바이너리와 권한이 제한된 파일은 전송 전에 정리해야 한다.
- 제출 저장에 실패하면 현재 시도 폴더를 유지한다. 초안 또는 제출 파일을 저장한 뒤에만 해당 폴더를 정리한다. 정리 실패는 별도 안내한다. 계정 전용 홈을 기한 없이 방치하거나 다른 사용자에게 재배정하지 않는다.
