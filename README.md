# AI 백준

> `dev` 대상 PR은 자동 검사를 거친다. 병합하거나 `dev`에 푸시하면 검사를 통과한 `apps/web`을 [개발 서버에 자동 배포](deploy/README.md)한다.

## 프로젝트

### 폴더 구조

| 폴더 | 맡는 일 | 기술 |
|---|---|---|
| `apps/web` | 새 화면 | Next.js |
| `apps/api` | 새 서버 | NestJS |
| `packages/contracts` | 여러 앱이 함께 쓰는 형식 | Zod |
| `packages/database` | DB 연결, 테이블, 마이그레이션 | PostgreSQL, Drizzle |
| `deploy/` | 웹 배포와 상태 확인 | Docker, Python, AWS Systems Manager |

- 다른 앱은 실제로 만들 때 폴더를 추가한다.
- 앱끼리는 서로의 코드를 import하지 않는다. 함께 쓰는 형식은 `packages/contracts`에 둔다.
- 이 저장소는 공개되어 있다. 키와 공개하면 안 되는 문제 데이터를 커밋하지 않는다.
- 팀이 합의한 문서는 `docs/`에 둔다. 합의하기 전이거나 공개하지 않을 문서는 git이 무시하는 `docs/private/`에 둔다.

### 실행

Node.js 24에서 `npm ci`을 한 번 실행한 뒤 필요한 앱만 켠다.

| 명령 | 주소 |
|---|---|
| `npm run dev` 또는 `npm run dev:web` | http://localhost:3000 (`/api`는 API 서버로 전달) |
| `npm run dev:api` | http://localhost:4000/api/health |

전체 확인은 `npm run lint`, `npm run typecheck`, `npm run test:apps`, `npm run build:apps`로 한다. `packages/`의 코드를 고치면 `npm run prepare`를 실행해야 다른 앱에 반영된다. `npm test`는 앱 테스트, `npm run build`는 전체 빌드를 실행한다. 빌드 후 `npm start`로 웹 앱을 연다.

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
