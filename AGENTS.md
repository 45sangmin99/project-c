# AI 백준 작업 규칙

AI 코딩 도구가 이 저장소에서 지킬 규칙이다. 폴더 구조와 실행 방법은 [README.md](README.md)에 있다.

## 작업 전에 읽을 문서

- `dev` 대상 PR 준비, 충돌 해결, 병합 또는 직접 푸시 전에는 [dev 병합과 배포 체크리스트](agent.md)를 읽고 따른다.
- TypeScript 코드를 쓸 때: [docs/coding-convention.md](docs/coding-convention.md)
- DB를 다룰 때: [docs/drizzle-convention.md](docs/drizzle-convention.md)
- `apps/web`을 고칠 때: [apps/web/AGENTS.md](apps/web/AGENTS.md)

## 지킬 것

- 이 저장소는 공개되어 있다. 키, 공개하면 안 되는 문제 데이터, `docs/private/`의 내용을 커밋하지 않는다.
- 웹 화면은 `apps/web`에 만든다. `deploy/`는 개발 서버의 배포 코드다. 요청받았을 때만 고친다.
- 여러 앱이 함께 쓰는 형식은 `packages/contracts`에, DB 코드는 `packages/database`에 둔다. 앱끼리 서로의 코드를 import하지 않는다.
- `packages/`의 코드를 고치면 `npm run prepare`를 실행해야 앱에 반영된다.

## 끝내기 전에

`npm run lint`, `npm run typecheck`, `npm run test:apps`를 실행한다. `packages/database`를 고쳤으면 `npm run db:up` 뒤에 `npm run test:db`도 실행한다. 배포 코드를 고쳤으면 `deploy/README.md`의 테스트를 실행한다.

## 커밋

Conventional Commits 형식을 따르고 한글로 쓴다. 예: `feat(api): 회원 가입 추가`. 타입과 자세한 규칙은 README의 "커밋 규칙"에 있다.

## 문제 응시

- 기업 과제를 추가하거나 응시 불가를 수정할 때 [EKS 응시 등록 절차](docs/practice-problems.md#eks에서-기존-공개-과제-연결하기)를 먼저 확인한다. 상세와 풀이 진입은 PracticeEntry와 PracticeWorkspace를 공유한다. 제출 문항이나 URL 입력이 필요하면 작업 종료 후의 공통 제출 단계에 연결한다. 자료 누락을 별도 풀이 화면이나 로컬 저장으로 우회하지 않는다.
