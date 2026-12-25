# AI 백준 작업 규칙

AI 코딩 도구가 이 저장소에서 지킬 규칙이다. 폴더 구조와 실행 방법은 [README.md](README.md)에 있다.

## 작업 전에 읽을 문서

- TypeScript 코드를 쓸 때: [docs/coding-convention.md](docs/coding-convention.md)
- DB를 다룰 때: [docs/drizzle-convention.md](docs/drizzle-convention.md)
- `apps/web`을 고칠 때: [apps/web/AGENTS.md](apps/web/AGENTS.md)

## 지킬 것

- 이 저장소는 공개되어 있다. 키, 공개하면 안 되는 문제 데이터, `docs/private/`의 내용을 커밋하지 않는다.
- 루트의 `index.html`, `*.js`, `*.mjs`, `*.css`, `assets/`, `editor/`, `deploy/`는 지금 배포 중인 기존 사이트다. 요청받았을 때만 고치고 옮기지 않는다. 새 기능은 `apps/`에 만든다.
- 여러 앱이 함께 쓰는 형식은 `packages/contracts`에, DB 코드는 `packages/database`에 둔다. 앱끼리 서로의 코드를 import하지 않는다.
- `packages/`의 코드를 고치면 `npm run prepare`를 실행해야 앱에 반영된다.

## 끝내기 전에

`npm run lint`, `npm run typecheck`, `npm run test:apps`를 실행한다. `packages/database`를 고쳤으면 `npm run db:up` 뒤에 `npm run test:db`도, 기존 사이트를 고쳤으면 `npm test`도 실행한다.

## 커밋

Conventional Commits 형식을 따르고 한글로 쓴다. 예: `feat(api): 회원 가입 추가`. 타입과 자세한 규칙은 README의 "커밋 규칙"에 있다.
