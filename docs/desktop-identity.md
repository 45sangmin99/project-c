# Sphinx 로그인과 개인 풀이 저장

**기본값은 데모 모드다.** 기존 [GitHub Actions 배포](../deploy/README.md)는 Next.js standalone 웹만 교체한다. [현재 실행 명령](../deploy/release.py)은 인증 환경 변수와 DB 인증서를 컨테이너에 전달하지 않는다. 저장소에 코드를 반영해도 소셜 로그인이 자동으로 켜지지 않는다.

## 서버 설정

웹 런타임에서만 아래 값을 읽는다. 비밀값은 배포 환경의 비밀 저장소로 관리한다. Git, 빌드 인자, 이미지, 로그, `NEXT_PUBLIC_*`에 넣지 않는다.

| 변수 | 용도 |
| --- | --- |
| `AUTH_ENABLED` | 정확히 `true`일 때만 활성화 |
| `AUTH_URL` | 브라우저에서 보는 HTTPS 원점. 경로 없이 지정한다. 로컬 루프백에서만 HTTP 허용 |
| `DATABASE_URL` | 웹 전용 PostgreSQL 연결 URL. 운영 TLS 설정은 아래 참고 |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google 웹 애플리케이션의 클라이언트 설정 |
| `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET` | GitHub OAuth App의 클라이언트 설정 |

한 제공자만 설정해도 된다. 각 제공자 콘솔에 `AUTH_URL` 뒤에 각각 `/api/auth/callback/google`, `/api/auth/callback/github`를 붙인 주소를 정확히 등록한다. 필수 설정이 없거나 완성된 제공자가 없으면 데모 화면을 유지하고 개인 저장 API는 거부한다.

## 로그인과 저장 흐름

- `/login`에서 같은 출처의 `POST /api/auth/login/{provider}`로 시작한다. [Google](https://developers.google.com/identity/openid-connect/openid-connect)과 [GitHub](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)는 state와 PKCE를 사용한다. 로그인 준비 쿠키는 10분간 유효하다. Google ID 토큰은 서명과 발급자, 대상, nonce를 확인한다.
- 제공자와 고유 사용자 번호의 조합으로 계정을 찾는다. 이메일로 계정을 합치지 않는다. 제공자 토큰은 로그인 처리 후 저장하지 않는다. AI 도구의 개인 로그인과 Sphinx 로그인은 독립적이다.
- 웹 세션은 4시간 후 만료한다. HTTPS에서는 `Secure`, `HttpOnly`, `SameSite=Lax` 쿠키에 임의 세션 값을 보관하고 DB에는 해시만 저장한다. `POST /api/auth/logout`은 세션을 폐기하고 쿠키를 지운다.
- `/api/attempt`는 로그인한 소유자의 초안과 제출물만 읽고 쓴다. 값은 최대 2 MiB다. 파일과 대화 내용은 저장 대상이므로 개인 키나 토큰을 붙여 넣지 않는다. 계정 파일 일부를 차단해도 자유 입력 내용 전체에서 비밀을 찾아내지는 못한다.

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
