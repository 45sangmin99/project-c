# Sphinx 개인 연습 환경

개인 문제에서만 동작한다. 웹과 API 모두 `WORKSPACES_ENABLED`를 생략하거나 `false`로 두면 기존 풀이 화면이 유지된다. 이 변경은 개발 서버를 배포하거나 AWS 자원을 만들지 않는다. 새 환경을 켜고 응시를 생성하면 실제 Fargate 비용이 발생한다.

## 연결 구성

```text
Next.js /problems/<problem>/solve
  ├─ /api/v1/attempts                  NestJS → PostgreSQL → ECS
  └─ /ws/v1/attempts/<attempt>          중계 모듈 → Redis 또는 DB와 ECS
                                               ↓ 사설 IP의 8787
                                      Gateway → /run/sphinx/pty.sock → Runner → Gateway → Sidecar → API → Raon
                                         ↓                           ↘ /workspace
                                    /run/collector/events.sock → Sidecar ↗
                                                             ├→ 비공개 S3
                                                             └→ 내부 NestJS → PostgreSQL 및 S3
```

인증에는 기존 웹 로그인과 공개 키 경로를 쓴다. 응시별 응답은 캐시하지 않는다. 공개 정적 파일만 CDN에 둔다. 공용 진입점은 `/api/v1/attempts`와 `/ws/v1/attempts/*`를 처리하고, 인증 쿠키와 WebSocket 업그레이드 헤더, Origin을 보존해야 한다. `/internal/v1/attempts/*`는 사이드카용 비공개 HTTPS 진입점으로만 전달한다. 요청 본문, 인증 헤더, 인증 화면 녹화를 끈다. 별도 중계 서버의 배포 단위는 미정이다.

## 등록 전 설정

| 위치 | 설정 |
| --- | --- |
| 웹과 API | 동일한 `WORKSPACES_ENABLED`, `WORKSPACE_PROBLEMS`와 기존 로그인 환경, 서버 전용 `RAON_API_KEY` |
| 웹 | 기존 `API_ORIGIN`을 사용한다. 공개 환경에서는 HTTPS와 WSS가 필요하다. |
| API | `DATABASE_URL`, 웹의 정확한 `WEB_ORIGIN`, `AWS_REGION` (기본 ap-northeast-2), `WORKSPACE_REDIS_URL`, `WORKSPACE_PRIVATE_BUCKET` |
| API의 실행 조건 | `WORKSPACE_CLUSTER`, 리비전까지 고정한 `WORKSPACE_DEFINITION`, `WORKSPACE_PUBLIC_SUBNET`, `WORKSPACE_TASK_SG` |
| 서명 | API에만 ES256 PKCS#8 PEM `WORKSPACE_SIGNING_KEY`를 주입한다. Gateway는 같은 쌍의 공개 키 `RELAY_PUBLIC_KEY`만 받는다. 태스크가 살아 있는 동안 같은 키 쌍을 유지한다. |
| 태스크 정의 생성 | ECR 다이제스트를 포함한 `RUNNER_IMAGE`, `GATEWAY_IMAGE`, `SIDECAR_IMAGE`, `WORKSPACE_EXECUTION_ROLE`, `RELAY_PUBLIC_KEY`, `INTERNAL_API_ORIGIN` |
| 필요 권한 | API에서 전용 정의의 RunTask, DescribeTasks, ListTasks, StopTask, 실행 역할에 대한 PassRole, 지정 S3 경로의 읽기·쓰기·목록·삭제를 허용한다. 태스크 실행 역할은 ECR 이미지 풀에만 쓴다. 작업 태스크에는 AWS 역할을 주지 않는다. |

루트에서 `npm ci` 및 `npm run prepare`로 의존성과 공유 패키지를 준비한다. 적용 대상 DB를 확인한 후 별도 승인 단계에서 `npm run db:migrate`로 관리자용 `0007`·`0008` 다음에 `0009_workspaces`를 반영한다. 웹은 `npm run dev:web`, API는 `npm run dev:api`로 시작할 수 있다. 새 설정을 켜기 전에 네트워크, 서명 키, DB, 태스크, 저장소를 갖춰야 한다. API 프로세스에 포함된 작업자가 미완료 응시를 재개한다.

### DB 권한

API 계정 이름이 `sphinx_api`인 경우, 관리자 마이그레이션까지 적용된 DB에 `0009_workspaces`를 적용한 후 다음 권한을 부여한다. 웹은 기존 인증 정보와 API로만 접근한다. 회원·관리자 테이블 권한과 계정 역할은 바꾸지 않는다. 회원별 동의 행을 잠그고 진행 중인 응시 하나만 허용하는 고유 인덱스로 중복 생성을 막는다.

```sql
GRANT SELECT, INSERT, UPDATE ON public.workspace_consents, public.workspaces, public.workspace_tasks TO sphinx_api;
GRANT SELECT, INSERT, DELETE ON public.workspace_tickets TO sphinx_api;
GRANT SELECT, INSERT ON public.workspace_requests, public.workspace_batches TO sphinx_api;
GRANT DELETE ON public.workspace_tasks, public.workspace_batches TO sphinx_api;
```

### 문제별 자료

예를 들어 공개 목록에 있는 `game-ops`를 허용하려면 다음 모양의 JSON을 두 서버의 `WORKSPACE_PROBLEMS`에 지정한다. 시간은 형식 예시다. 실제 문제와 일치하는 값과 새로운 자료 버전 경로를 사용한다.

```json
{"game-ops":{"durationSeconds":7200,"submissionLimit":104857600,"materialsKey":"practice-materials/game-ops/v1/manifest.json"}}
```

자료는 응시자에게 배포해도 되는 파일만 별도 목록에 넣는다. `[{"path":"data/input.csv","text":"id,value\\n1,2"}]` 형식이며 파일이 없으면 `[]`다. 공개 저장소, `apps/web/public`, CDN에 올라간 자료는 이미 공개된 자료다. 비공개 원본과 채점 데이터는 이곳에 두지 않는다. 아래 도구는 로컬 파일만 만든다.

```sh
cd infra/desktop-agent
node package-materials.mjs /private/allowed-files.json /private/new-materials
```

비공개 버킷의 `practice-materials/<problem>/<version>/`에 `objects/<sha256>`를 먼저 넣고 `manifest.json`을 마지막에 둔다. 같은 경로를 덮어쓰지 않는다. API는 시작을 확정한 뒤에만 해당 응시의 사이드카에 짧은 서명 URL을 발급한다. 응시별 파일은 `workspaces/<uuid>/backup/`, `submissions/<submissionId>/`, `logs/`로 나뉜다. 버전 관리가 켜져 있으면 삭제 표시만 남을 수 있으므로 실제 영구 삭제와 보관 정책을 별도로 검토한다.

### 전용 이미지와 실행 정의

작업 공간은 라온 API를 사용한다. 웹과 API에만 키를 설정하고 작업 컨테이너에는 제공하지 않는다. 웹, API, 사설 중계기와 세 컨테이너 이미지를 함께 갱신한다.

```sh

docker build -f Dockerfile.workspace --platform linux/amd64 --target runner -t sphinx-runner .
docker build -f Dockerfile.workspace --platform linux/amd64 --target gateway -t sphinx-gateway .
docker build -f Dockerfile.workspace --platform linux/amd64 --target sidecar -t sphinx-sidecar .
node workspace-task.mjs > /private/sphinx-personal-practice.json
```

생성 도구는 AWS CLI의 `ecs register-task-definition --cli-input-json`에 전달할 JSON만 출력한다. Windows PowerShell 5의 출력 리다이렉션은 UTF-16이므로 UTF-8로 저장한다. 실행 정의는 256 CPU 단위, 512MiB, 별도 컨테이너 세 개, 태스크별 임시 볼륨으로 구성한다. 공인 IPv4와 IGW를 사용한다. 새 NAT, EFS, Kafka, SQS, EventBridge는 추가하지 않는다.

### 작업용 이미지에 SOCI 색인 붙이기

**`runner` 이미지를 새로 만들 때마다 색인도 다시 붙인다.** Fargate는 색인이 있으면 이미지를 다 받기 전에 컨테이너를 켠다. 빠뜨려도 동작하지만 켜지는 시간이 약 23초에서 60초로 돌아간다. 색인을 붙여도 레이어와 설정은 바뀌지 않고 이미지 다이제스트만 바뀐다.

[soci-snapshotter](https://github.com/awslabs/soci-snapshotter/releases)의 `soci`(0.16.1로 확인)와 `skopeo`를 쓴다. `soci`는 Linux에서만 실행되므로 macOS에서는 컨테이너 안에서 실행한다. Docker는 containerd 이미지 저장소를 써야 한다.

```sh
# SOURCE는 다이제스트까지 적은 runner 이미지, TARGET은 같은 ECR 저장소의 새 태그다. 태그는 덮어쓸 수 없다.
docker pull --platform linux/amd64 "$SOURCE"
docker save --platform linux/amd64 "$SOURCE" -o runner.tar
soci convert --standalone --platform linux/amd64 --format oci-archive runner.tar runner-soci.tar
aws ecr get-login-password | skopeo login --username AWS --password-stdin --authfile auth.json "${TARGET%%/*}"
skopeo copy --all --preserve-digests --authfile auth.json oci-archive:runner-soci.tar "docker://$TARGET"
rm auth.json
```

1. 새 태그의 다이제스트를 `RUNNER_IMAGE`에 넣어 실행 정의를 등록한다.
2. API 서버의 역할에 새 정의 리비전의 `ecs:RunTask` 권한을 더한다. 빠뜨리면 가상 환경을 켤 수 없다.
3. API의 `WORKSPACE_DEFINITION`을 새 리비전으로 바꾸고 API를 다시 배포한다. 이미 켜진 응시는 이전 리비전을 계속 쓰므로 이전 권한은 바로 지우지 않는다.

켜진 직후 도구를 처음 실행할 때는 파일을 그때 받느라 4~5초 느리다. 컨테이너 안에서 `$ECS_CONTAINER_METADATA_URI_V4`의 `Snapshotter`가 `soci`이면 색인을 쓰고 있는 것이다.

## 외부에서 확인할 사항

- 네트워크에서 사설 8787은 중계 계층만 접근하고 태스크 간 연결, DB·Redis·관리망 직접 접근을 차단해야 한다. 허용된 AI 공급사, 검색, npm, PyPI 외 목적지 차단 기술은 미정이다. 태스크 정의만 등록해도 이 통제가 적용되는 것은 아니다.
- Bash는 일반 계정으로 실행한다. 모델은 셸 명령을 실행할 수 없고 작업 폴더 내 텍스트 파일만 수정할 수 있다.
- Runner는 대화와 작업 파일을 사설 수집 경로로 전달한다. API는 태스크 인증과 응시 상태를 확인하고 라온을 호출한다. 선택한 도구는 화면에만 사용한다.

## 수강신청 dev 설정

- 웹과 API 모두 `WORKSPACE_PROBLEMS`에 `musinsa` 하나만 등록한다. 제한 시간은 10,800초다. 자료는 공개 지문만 사용하는 별도 버전으로 올린다. 개인 연습에만 적용한다.
- API의 `WORKSPACE_WEB_ORIGIN`은 브라우저 HTTPS 주소다. 내부 로그인 검증용 `WEB_ORIGIN`은 유지한다. `WORKSPACE_MAX_ACTIVE=1`일 때는 신규 응시를 생성하는 트랜잭션에만 정원 잠금을 건다. 일시 이탈과 회수 대기 중에도 자리를 유지한다.
- 실행 권한은 사전에 등록한 정의 리비전과 클러스터로 제한한다. 실행 시 `SphinxPurpose=personal-practice` 태그를 지정하며 해당 태그가 붙은 태스크만 종료할 수 있다. 태스크에는 이미지 가져오기 전용 실행 역할만 부여한다.
- 사설 수집기에는 `INTERNAL_API_ORIGIN`과 공개 인증서 `INTERNAL_API_CA`를 사용한다. 인증서를 갱신하면 새 태스크 정의 리비전과 실행 권한도 함께 교체한다. 사설 키, 공급사 인증값, 로그인 이력은 이미지와 태스크 정의에 넣지 않는다.
- `dev-bridge.mjs`는 기존 dev 서버의 사설 주소에서만 사용한다. 태스크 보안 그룹만 접근하는 9443은 인증이 필요한 수집 경로만 API로 전달한다. 9444는 `WORKSPACE_OUTBOUND_PROXY`에 지정하는 HTTPS CONNECT 중계다. 허용 목록의 목적지로만 연결하고 TLS 내용과 접속 로그를 저장하지 않는다. 이미지와 S3 전송에는 별도 보안 그룹 규칙을 쓴다. 이 개발용 구성은 운영 환경의 격리 방식이나 공급사 정책을 확정하지 않는다.
- 테스트는 저장소 루트에서 `node --test infra/desktop-agent/raon.test.mjs infra/desktop-agent/dev-bridge.test.mjs`로 진행한다.
- 사용자 과실이 별도로 확인돼 ECS에 `UserInitiated`와 `SPHINX_CONFIRMED_USER_RESOURCE_LIMIT`이 함께 기록된 경우만 복구 횟수를 차감한다. 일반 종료와 원인 미상은 시스템 장애로 본다. 자동 귀책 분류는 보류했다.
- 이후 별도 승인 단계에서 개인 인증, 동일 파일명으로 두 명 동시 작업, 새로고침, 중복 연결, 파일 및 로그 실패, 태스크 교체, 마감·제출 재시도, 종료 후 제출 파일 열기, 임시 자원 삭제를 실제 환경에서 확인한다.

## 응시 행동 기록

- 새 응시는 `attempt-evidence-v3` 고지에 동의해야 한다. v2 응시자는 기존 상세 기록만 유지하고 v1 및 이전 응시에는 소급하지 않는다. 복구나 재접속으로 고지 버전이 올라가지 않는다. 학습 동의는 별도다.
- CLI를 제공하는 실행 이미지에서 동의한 이번 응시의 질문과 최종 답변, 허용 필드의 도구 입력과 결과를 저장한다. Codex와 Claude Code는 공식 UserPromptSubmit·Stop·PreToolUse·PostToolUse에서 가져온다. Antigravity는 ACP 문답과 도구 훅을 결합한다. 본문은 요약하지 않고 민감한 값만 가린다. 해당 응시의 풀이 과정 기록에서 확인할 수 있다.
- 수집기는 로그인 완료 후 풀이가 시작된 동안에만 선택한 CLI에 본문 전송을 요청한다. 인증 파일·헤더·환경값·내부 추론·과거 대화·지원하지 않는 도구 형식은 제외한다. 훅 본문은 한 항목에 최대 128,000자이며 누락, 민감정보, 크기 초과와 중단은 사유만 남긴다. 개인 CLI의 대화 파일이나 터미널 화면을 복제하지 않는다.
- 라온은 서비스 계정의 학습·개선 이용 거부를 확인한 환경에서만 `WORKSPACE_RAON_OPT_OUT_CONFIRMED=true`로 설정한다. 공급사별 호스팅 및 기록 권한이 확인된 환경에서만 개인 CLI 프로필을 제공한다. 라온 단독 프로필은 다른 CLI를 설치하거나 실행하지 않는다.
- 전송 전과 수집 시 같은 경로·민감정보 검사를 거친다. 인증 구간, 개별 키 입력, 클립보드 원문, 온전한 터미널 출력은 기록하지 않는다. 파일 변경은 저장 전후의 해시와 변경 근거가 일치할 때 주체를 연결한다. 자동으로 연 파일과 주체를 확인할 수 없는 변경은 사용자 행동으로 단정하지 않는다.
- 제출 시 `activity-index.json`에 배치 순서, 해시, 누락과 충돌을 남긴다. 본인은 서술 평가를 마친 뒤 리포트에서 확인한다. 누락·지원하지 않는 항목은 감점에 쓰지 않는다. 별도 30일 삭제 정책은 적용하지 않았다.
- 저장소 루트에서 `node --test infra/desktop-agent/workspace-evidence.test.mjs infra/desktop-agent/workspace-hooks.test.mjs infra/desktop-agent/raon.test.mjs`로 합성 입력을 검사한다. Linux 이미지 연결 검사는 `bash infra/eks/tests/runner-image.sh`로 실행한다.

## Pi 연결

- `workspace/pi.mjs`가 Pi를 RPC로 실행하고 `workspace/pi-extension.mjs`가 Pi 안에서 실행 전 확인, 기록, 하위 에이전트를 맡는다. 하위 에이전트에도 같은 확장을 붙여 빠지는 기록이 없게 한다.
- 모델 요청은 Pi → Sidecar(`127.0.0.1:8790`) → API → AI 게이트웨이로 간다. 모델 고정, 응시 상태, 동시 요청 수는 API가 확인한다. 요청마다 `x-sphinx-call` 번호를 붙여 게이트웨이 로그와 응시 기록을 잇는다.
- 남기는 기록: 프롬프트와 답변, 모델 호출마다 요청한 모델과 답한 모델, 토큰, 재시도와 취소, 파일 수정 요청의 경로와 내용, 명령어와 종료 코드, 승인 여부, 하위 에이전트의 같은 기록. 명령 출력 전체는 남기지 않고 테스트 요약만 남긴다.
- 긴 대화를 줄이려고 Pi가 스스로 부른 모델은 `purpose: compaction`으로 남긴다. 이 요청에는 Pi가 번호를 붙이지 않는다. 번호가 없는 요청은 Sidecar가 `model.unlinked`로 따로 남긴다. 압축 기록과 짝이 맞지 않으면 누군가 중계 주소를 직접 부른 것이다.
- 취소한 요청은 토큰을 받지 못할 수 있다. 0으로 적지 않고 비워 둔다. 정확한 값은 게이트웨이 로그에서 확인한다.
- 명령이 실행되는 동안 바뀐 파일은 그 명령의 번호에 잇되 주체는 `UNKNOWN`으로 둔다. 같은 때 응시자가 고쳤을 수도 있다. 명령 둘이 함께 돌면 잇지 않는다.
- 명령어, 수정 내용, 모델 호출마다의 글은 도구 입력까지 알린 `attempt-evidence-v3`에 동의한 응시에서만 남긴다. 그 전 응시에는 도구 종류, 결과, 토큰만 남긴다.
- 비밀과 개인정보는 다른 AI와 같은 `redactText`로 가린다. 프롬프트는 가린 뒤 AI에게 보낸다. 환경 변수를 출력하는 명령처럼 안전하게 나눌 수 없는 글은 내용을 빼고 실행했다는 사실, 종료 코드, 승인 여부만 남긴다. AI가 읽는 파일의 내용은 가리지 않는다. 가린 글로 파일을 고치면 원본이 망가지기 때문이다.
- 작업 폴더의 Pi 확장, 설정, MCP는 불러오지 않는다. `AGENTS.md`, `CLAUDE.md`, `.agents/skills`, `.pi/prompts`만 읽는다.
- `PI_SCRIPT=<pi의 dist/bundle/cli.js> node --test infra/desktop-agent/pi.test.mjs`로 실제 Pi와 가짜 게이트웨이를 맞춰 본다. `PI_SCRIPT`가 없으면 실제 실행 시험은 건너뛴다.

## 새 풀이 화면(ADE)

코드는 `apps/web/src/components/solver/ade`에 있다. 기본은 기존 화면이고, 웹 서버의 `ADE_STUDIO`로 연다. 값을 지우고 웹을 다시 켜면 모두 기존 화면으로 돌아간다. 진행 중인 응시도 새로고침하면 바뀐 화면으로 이어진다.

| `ADE_STUDIO` | 열리는 화면 |
|---|---|
| 없음 | 모두 기존 화면 |
| `choice` | 풀이 주소에 `studio=ade`를 붙인 사람만 새 화면 |
| `all` | 모두 새 화면. `studio=classic`을 붙이면 기존 화면 |

AI를 고르고 로그인하는 준비 단계와, 문항에 답하는 기업 과제(`rastra-`)는 기존 화면을 쓴다. Runner는 `session.state`의 `features`로 지원하는 기능을 알리고, 웹은 목록에 없는 기능을 숨긴다. 예전 이미지는 목록을 보내지 않는다.

### 내 컴퓨터에서 열기

AWS, DB, 로그인 없이 실제 Gateway, Runner, Sidecar, Pi를 컨테이너 하나에서 켠다. 응시 API와 저장소, 모델만 `testing/local/server.mjs`가 대신한다. Docker가 필요하고, 루트에서 `npm ci`와 `npm run prepare`를 먼저 한다.

```sh
./infra/desktop-agent/testing/local/start.sh   # 응시 API 4000번. 바꾸려면 STUDIO_PORT
npm run dev:web                                # STUDIO_PORT를 바꿨으면 API_ORIGIN=http://127.0.0.1:<포트>
```

개발 서버에서 문제 상세의 **새 풀이 화면 체험하기 β**를 누르거나 http://localhost:3000/prototype/studio 를 연다. 선택한 문제 대신 로컬 서버의 도서관 예제가 열린다. `studio=classic`을 붙이면 같은 응시를 기존 화면으로 연다.

- 가짜 모델은 요청에 든 말로 할 일을 고른다. "고쳐"는 파일을 읽고 고치고 테스트까지 실행하고, "나눠"는 하위 에이전트를 부르고, "오래"는 긴 답을 쓴다. 대본은 `testing/local/model-script.mjs`다.
- 실제 모델을 쓰려면 `STUDIO_MODEL_URL`, `STUDIO_MODEL`, `STUDIO_MODEL_KEY`를 넣는다. 키는 컨테이너의 환경 변수에만 두고 파일에 적지 않는다.
- `workspace/`를 고치면 컨테이너만 다시 켠다. `curl -X POST localhost:4000/dev/reset`은 새 응시를 만들고, `/dev/events`는 지금까지 남은 응시 기록을 보여 준다.
- `STAFF=none`은 담당자가 없는 문제로, `PREVIEW=off`는 미리보기 도메인을 설정하지 않은 서버처럼 켠다.
- 제출 뒤의 분석과 후속 질문은 API 서버의 일이라 여기에서는 나오지 않는다.

### 세션

Pi에서만 여러 세션을 연다. 세션마다 Pi 프로세스를 따로 켜고(`pi-sessions.mjs`), 한꺼번에 세 개까지 살려 둔다. 첫 세션의 소식은 예전 웹도 읽도록 그대로 보내고 나머지는 `session.event`로 감싼다. 기록에는 세션 번호가 `agentId`로 남는다. 되돌리기는 AI가 고친 파일만 고치기 전으로 돌리고, 그 뒤에 다시 달라진 파일은 그대로 둔다.

### Git

- 처음 받은 파일로 첫 커밋을 만든다. 저장소는 `/workspace`이고 다른 워크트리는 `/worktrees/<이름>`에 둔다.
- 모든 Git 명령은 응시자 계정(11001)으로 실행하고 훅과 외부 비교 프로그램을 끈다. Runner(root)가 응시자의 설정이나 훅을 실행하지 않는다.
- 모든 브랜치와 워크트리를 `.sphinx/repository.bundle` 하나로 묶어 파일 저장본에 넣는다. 새 컨테이너에서 커밋하지 않은 변경까지 되살린다.
- 제출물은 `main`의 파일이다. `main`을 꺼낸 워크트리가 있으면 거기의 커밋하지 않은 파일도 들어간다. 합치지 않은 브랜치는 제출하지 않는다.

### 미리보기

응시자나 AI가 켠 서버의 포트를 1.5초마다 찾아 웹에 알린다(`preview.mjs`). 두 가지 방법으로 본다.

- 응답: Runner가 주소를 GET으로 읽어 기존 WebSocket으로 보낸다. 배포 설정이 필요 없다.
- 화면: 브라우저가 별도 도메인으로 연다. 중계 서버(`preview-proxy.ts`)가 Gateway의 8787번으로 넘기고, Gateway(`preview-proxy.mjs`)는 응시자 계정이 연 포트에만 잇는다.

화면을 켜려면 다음이 필요하다. 설정하지 않으면 응답만 나온다.

| 필요한 것 | 내용 |
|---|---|
| 도메인 | 풀이 화면과 **등록 도메인이 다른** 주소. 응시자의 코드가 실행되므로 같은 도메인의 하위 주소를 쓰면 쿠키를 심을 수 있다 |
| 이름과 인증서 | `*.<도메인>`을 중계 서버로 보내고, 같은 이름의 인증서를 쓴다. Host를 그대로 넘기고 WebSocket을 지원해야 한다 |
| 중계 서버의 환경 변수 | `WORKSPACE_PREVIEW_ORIGIN=https://{id}.<도메인>` |

NetworkPolicy는 바꾸지 않는다. 이미 열려 있는 8787번을 쓴다. 주소는 응시와 포트마다 다르고 서명이 들어 있어 짐작할 수 없으며, 풀이가 끝나거나 멈추면 열리지 않는다. 주소를 받은 사람은 풀이 중에 볼 수 있다.
