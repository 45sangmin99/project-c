# AI 백준

> 지금 배포되는 사이트는 저장소 루트의 정적 파일이다. 새 서비스는 `apps/`에서 만든다. `dev` 배포가 루트의 `index.html`과 참조 파일을 읽으므로 옮기지 않는다. 배포 프로그램은 저장소 ZIP을 32MB까지만 받으므로 큰 파일도 올리지 않는다.

## 새 서비스

### 폴더 구조

| 폴더 | 맡는 일 | 기술 |
|---|---|---|
| `apps/web` | 새 화면 | Next.js |
| `apps/api` | 새 서버 | NestJS |
| `packages/contracts` | 여러 앱이 함께 쓰는 형식 | Zod |
| `packages/database` | DB 연결, 테이블, 마이그레이션 | PostgreSQL, Drizzle |
| 루트의 `index.html`, `*.js`, `*.mjs`, `*.css`, `assets/`, `editor/` | 지금 배포되는 기존 사이트 | HTML, JavaScript |
| `deploy/` | 기존 사이트 배포 프로그램 | Python |

- 다른 앱은 실제로 만들 때 폴더를 추가한다.
- 앱끼리는 서로의 코드를 import하지 않는다. 함께 쓰는 형식은 `packages/contracts`에 둔다.
- 이 저장소는 공개되어 있다. 키와 공개하면 안 되는 문제 데이터를 커밋하지 않는다.
- 팀이 합의한 문서는 `docs/`에 둔다. 합의하기 전이거나 공개하지 않을 문서는 git이 무시하는 `docs/private/`에 둔다.

### 실행

Node.js 24에서 `npm install`을 한 번 실행한 뒤 필요한 앱만 켠다.

| 명령 | 주소 |
|---|---|
| `npm run dev:web` | http://localhost:3000 (`/api`는 API 서버로 전달) |
| `npm run dev:api` | http://localhost:4000/api/health |

전체 확인은 `npm run lint`, `npm run typecheck`, `npm run test:apps`, `npm run build:apps`로 한다. `packages/`의 코드를 고치면 `npm run prepare`를 실행해야 다른 앱에 반영된다. `npm run dev`, `npm test`, `npm run build`는 아래 기존 사이트용이다.

### API 문서

`npm run dev:api`를 켜고 http://localhost:4000/api/docs 를 연다. 컨트롤러와 Zod 스키마에서 자동으로 만들어진다.

- 요청은 `@Body({ schema })`, 응답은 `@ApiOkResponse({ standardSchema })`에 `packages/contracts`의 스키마를 넣는다. 예시는 `apps/api/src/health/health.controller.ts`에 있다.
- `API_DOCS=true`일 때만 열린다. 로컬 설정은 `apps/api/dev.env`에 있다. 운영 환경에는 이 변수를 넣지 않는다.
- 화면을 그리는 스크립트를 외부 CDN에서 받으므로 인터넷 연결이 필요하다.

### DB

Docker가 필요하다. 로컬 DB는 5433 포트를 쓰고, 다른 DB에 연결하려면 `DATABASE_URL`을 지정한다.

| 명령 | 하는 일 |
|---|---|
| `npm run db:up` | 로컬 PostgreSQL 시작 |
| `npm run db:migrate` | 마이그레이션 적용. 첫 테이블을 만든 뒤부터 쓴다 |
| `npm run db:generate` | 테이블 정의(`src/schema`)를 고친 뒤 마이그레이션 생성. 생긴 파일도 함께 커밋한다 |
| `npm run test:db` | 실제 PostgreSQL에 연결되는지 테스트 |

### 코딩 컨벤션

`apps/`와 `packages/`의 코드는 [코딩 컨벤션](docs/coding-convention.md)을 따른다. DB를 다룰 때는 [Drizzle 사용 규칙](docs/drizzle-convention.md)도 따른다.

### 커밋 규칙

[Conventional Commits 1.0.0](https://www.conventionalcommits.org/ko/v1.0.0/)을 따르고, 설명과 본문은 한글로 쓴다.

```
<타입>[(적용 범위)]: <설명>

[본문]

[꼬리말]
```

| 타입 | 쓰는 때 |
|---|---|
| `feat` | 기능 추가 |
| `fix` | 버그 수정 |
| `docs` | 문서 변경 |
| `refactor` | 동작을 바꾸지 않는 코드 개선 |
| `test` | 테스트 추가와 수정 |
| `build`, `ci` | 빌드와 의존성, CI 설정 |
| `chore` | 그 밖의 작업 |

- 적용 범위는 생략할 수 있다. 쓸 때는 폴더 이름을 쓴다. 예: `feat(api): 회원 가입 추가`
- 기존 사용법과 호환되지 않는 변경은 콜론 앞에 `!`를 붙인다. 예: `feat(contracts)!: 상태 확인 형식 변경`

## 기존 사이트

저장소 루트의 **`index.html`을 더블클릭**하면 된다. 라온 서버가 실행 중이면 파일을 직접 연 상태에서 CLI와 라온 채팅이 자동으로 연결된다. HTML 빌드가 필요하지 않다.

Windows에서 재부팅 후 처음 라온을 사용할 때는 `start.cmd`를 한 번 실행한다. 이 명령은 로컬 서버를 켜고 같은 `index.html`을 연다. 이미 화면을 열었다면 `start.cmd --no-browser`로 서버만 켤 수도 있다. 열어 둔 화면은 자동으로 다시 연결된다. 실패한 질문은 원할 때 직접 다시 보낸다. Windows 시작프로그램은 등록하지 않는다.

다른 환경에서는 Node.js 22 이상으로 저장소 루트에서 `npm run dev` 또는 `node server.mjs`를 실행한다. 별도 패키지 설치는 필요 없다.

### 문제 풀기

![중앙 IDE와 하단 CLI 명령어, 오른쪽 라온 채팅](preview-studio.png)

[AI 문제 목록](preview.png) · [코테 문제 목록](preview-coding.png)

**AI문제 풀기**에서 프로그래머스의 AI 실습, 코파 프로브, 카카오 탑백을 선택하면 IDE가 열린다. 처음 열면 응시 안내에서 시작을 누른다. AI 이해도는 객관식, 코테풀기는 기존 코드 편집기를 사용한다.

- 왼쪽은 문제 설명, 가운데는 편집기와 CLI, 오른쪽은 라온 채팅이다. 경계선을 드래그해서 크기를 바꾸거나 두 번 클릭해 원래 크기로 되돌린다. 좁은 화면에서는 상단 탭으로 전환한다.
- 첫 파일이 채점 대상이다. AI 실습은 `prompt.md`, 코파 프로브는 `solution.md`, 카카오 탑백은 `answer.txt`이다. 추가 파일과 `notes.md`는 작업용이다.
- `Ctrl+S`로 저장하고 `Ctrl+F`로 검색한다. 실습에서 `Ctrl+Enter`를 누르면 프롬프트를 모의 실행한다. IDE의 폴더와 파일은 브라우저 안에서만 관리된다.
- 하단 터미널과 라온 채팅 모두 Enter로 질문을 보내고 Shift+Enter로 줄을 바꾼다. 대화는 각각 별도로 유지된다. CLI에서 클립 버튼을 누르면 선택한 영역 또는 현재 파일이 다음 질문에 첨부된다. CLI의 응답 속 코드는 복사하거나 편집기에 삽입할 수 있다.
- CLI에서 `/`를 누르고 방향키와 Enter로 명령을 고른다. `/settings`, `/file`, `/new`, `/wrap`, `/save`, `/clear`, `/help`를 사용할 수 있다. AI 실습의 `/run`은 프롬프트를 모의 실행한다. 운영체제 명령을 실행하는 셸 기능은 없다.
- 오른쪽 라온 채팅은 지금 풀고 있는 문제의 조건, 용어와 확인 가능한 사실만 안내한다. 정답, 완성된 풀이, 정오 판정, 다른 문제의 내용은 제공하지 않는다. 코파 프로브에서 ‘단서’를 누르면 질문으로 확인한 내용을 다시 볼 수 있다.

### 라온 연결과 데이터

로컬 서버는 이 PC의 `127.0.0.1:5190`에서만 동작한다. 서버는 `RAON_API_KEY` 환경 변수와 저장소 루트의 `.env` 순서로 설정을 읽는다. 새 PC에서는 본인 키를 사용해 `RAON_API_KEY=본인키` 형식의 `.env`를 만든다. 키는 브라우저나 HTML에 포함되지 않는다. 서버 주소는 `http://127.0.0.1:5190/`이다.

라온 채팅과 CLI는 `raon-1-mini`를 사용한다. ‘요청 가능’은 서버가 키를 읽었다는 뜻이고 ‘연결됨’은 모델 응답을 수신한 상태이다. 민감한 내용은 보내지 않는다.

- 오른쪽 채팅은 라온에 문제 이름, 항목 제목, 필요한 경우 최근 주제, 현재 질문만 전달한다. 라온이 고른 항목이 문제와 질문에 맞을 때만 서버에서 승인한 사실 한 가지를 보여 준다. 사용자 출제 코파 프로브는 출제자가 등록한 해당 단서를 사용한다. 답안 요청 등은 서버에서 바로 거절할 수 있다. 등록되지 않은 내용은 확인할 수 없다고 안내한다.
- CLI에는 문제 설명, 공개된 입력과 목표 출력, 최근 CLI 대화 최대 5회와 직접 첨부한 내용이 전달된다. 응답은 실시간으로 표시된다.

실습 실행, 코드 실행, 채점, 통계, 토큰, 레이팅은 시연용이다. 기록은 현재 브라우저에 저장되며, 직접 연 HTML과 로컬 웹 주소의 기록은 서로 분리된다. 서버가 꺼진 동안에는 HTML에서 편집과 모의 채점을 할 수 있다.

### 파일 만들기

- `npm run build` 또는 `node bundle.mjs`는 현재 폴더에 단일 파일 `AI-백준.html`을 만든다. 출력 경로를 첫 인수로 지정할 수 있다. 서버는 시작할 때 `.local/file-id`와 `.local/file-access.js`를 준비한다. 원본과 단일 HTML 모두 이 PC의 서버에 연결할 수 있다. 개인용 단일 HTML과 `.local`, `.env`를 공개하지 않는다.
- `npm test` 또는 `node --test server.test.mjs`로 라온 중계, 오류 처리와 파일 접근 제한을 테스트한다. 테스트에서는 실제 키와 라온 API를 사용하지 않는다.
- 편집기 소스는 `editor/entry.js`이다. 수정한 경우에만 `editor` 폴더에서 `npm install`과 `npm run build`를 실행한 뒤 HTML을 다시 만든다.
- CodeMirror와 관련 라이브러리, Lucide, Pretendard 라이선스는 `assets`에 있다.
