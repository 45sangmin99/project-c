# dev 병합과 배포 체크리스트

**충돌이 남았거나 최신 변경을 합친 결과가 검사를 통과하지 못했다면 병합을 멈춘다.** `dev` 대상 PR은 검사만 한다. PR 병합과 `dev` 직접 푸시는 문서만 바뀌어도 [자동 배포](.github/workflows/dev-site.yml)를 시작한다.

## 1. 최신 dev와 비교한다

저장소 루트에서 실행한다.

```sh
git status -sb
git fetch origin dev
git diff --name-status origin/dev...HEAD
git diff --name-status HEAD...origin/dev
```

- 위 두 목록은 각각 내 브랜치와 `dev`에서 바뀐 파일이다. 양쪽에서 수정했거나 한쪽에서 삭제한 파일은 자동으로 병합되더라도 내용을 대조한다.
- 작업 브랜치와 PR의 대상 브랜치가 맞는지 확인한다. 미커밋 작업은 먼저 보존한다. 다른 사람의 변경을 지우거나 `dev`에 강제 푸시하지 않는다.
- 새 작업은 최신 `origin/dev`에서 시작한다. 기존 작업은 작업 브랜치에서 `git merge origin/dev`로 최신 변경을 합치거나 별도 작업 공간에서 병합 결과를 검증한다.
- **예전 정적 사이트 브랜치로 `dev`를 덮어쓰지 않는다.** 필요한 화면만 `apps/web`에 옮긴다. 삭제된 루트 `index.html`, `server.mjs`, `server.test.mjs`, `deploy/sync.py`를 복원하거나 실행 명령을 예전 방식으로 되돌리지 않는다.

## 2. 충돌은 파일별로 해결한다

`git diff --name-only --diff-filter=U`로 충돌 파일을 찾는다. 양쪽 변경의 목적을 비교하고 필요한 부분을 합친다. 전체 파일에 일괄적으로 `ours` 또는 `theirs`를 적용하지 않는다.

| 충돌 위치 | 보존할 내용 |
| --- | --- |
| `package.json`, `package-lock.json` | 루트 작업 명령과 각 워크스페이스의 의존성을 먼저 합친다. 잠금 파일이 충돌하면 Node.js 24 환경에서 `npm install --package-lock-only --ignore-scripts`로 갱신하고 양쪽 버전 변경이 유지됐는지 검토한다. |
| `apps/web/src/app`, `apps/web/src/components` | 페이지 경로, 공통 레이아웃, 링크 목적지와 컴포넌트 인자를 함께 확인한다. 파일을 옮겼다면 import 경로와 대소문자도 맞춘다. |
| [Next.js 설정](apps/web/next.config.ts), [Dockerfile](apps/web/Dockerfile) | `output: 'standalone'`, 모노레포 루트 설정, `server.js`, `.next/static`, `public` 복사를 유지한다. 컨테이너 내부 포트는 3000, EC2 공개 포트는 80이다. |
| `.github/workflows/dev-site.yml`, `deploy/` | 일반 기능 작업에서 임의로 바꾸지 않는다. PR은 검사만 하고 `dev` 푸시에서만 배포한다. [시작 대기와 HTTP 검사](deploy/build-web.sh), [최신 커밋 확인과 실패 시 복구](deploy/release.py)를 유지한다. |

- 해결한 파일만 `git add`로 지정한다. 충돌 파일 목록이 비었고 `git diff --cached --check`가 통과했는지 확인한다.
- 삭제와 복구 중 어느 쪽이 맞는지 불분명하면 파일과 쟁점을 공유한다. 미커밋 작업 없이 시작한 병합을 취소하려면 `git merge --abort`를 쓴다.

## 3. 합친 결과를 검사한다

Node.js 24에서 다음 명령을 실행한다. 실패한 검사를 건너뛰거나 통과시키려고 테스트를 지우지 않는다.

```sh
npm ci
npm run lint
npm run typecheck
npm run test:apps
npm run build:apps
```

- DB를 수정했으면 [저장소 규칙](AGENTS.md)에 따라 DB 테스트를 실행한다. 배포 변경은 [배포 테스트와 서버 반영 절차](deploy/README.md)도 확인한다. EC2에 설치된 서비스와 SSM 명령 문서는 푸시만으로 갱신되지 않는다.
- 웹을 바꿨으면 빌드 후 `npm start`로 홈과 변경한 화면을 직접 열고 새로고침, 메뉴 이동, CSS 로딩을 확인한다. 자동 배포 대상은 `apps/web`과 `apps/api`다. API는 서버에 설정이 있을 때만 켜지고, 마이그레이션은 [직접 적용](deploy/README.md#시험-감독-api)한다.
- 충돌을 해결한 병합은 `git merge --continue`로 마친다. `git diff --check origin/dev...HEAD`와 PR의 변경 파일을 확인한다. 비밀키, `.env`, 빌드 산출물이 섞이지 않아야 한다.
- 병합 직전에 `git fetch origin dev`로 최신 상태를 확인한다. 검사 후 `dev`나 PR에 새 커밋이 추가됐다면 최신 조합으로 다시 검사한다. PR의 최신 `verify`가 성공해야 병합한다.

## 4. 배포 결과를 확인한다

- [ ] [GitHub Actions](https://github.com/45sangmin99/project-c/actions/workflows/dev-site.yml)에서 해당 `dev` 푸시의 `verify`와 `deploy`가 모두 성공했다. 연속 푸시로 이전 실행이 취소됐다면 최신 실행을 확인한다.
- [ ] 서버의 `/health.txt`가 `ok`이고 `/version.txt`가 배포한 `dev` 커밋의 40자리 SHA와 일치한다. 최신 SHA는 `git fetch origin dev` 후 `git rev-parse origin/dev`로 확인한다.
- [ ] 홈과 변경한 화면을 직접 열어 주요 동작을 확인했다. 홈이 열려도 다른 페이지에서 404나 실행 오류가 발생할 수 있다.

**실패하면** 먼저 실행 로그와 실제 서비스 버전을 확인한다. `verify`가 실패하면 배포를 시작하지 않는다. 새 컨테이너는 임시 포트에서 먼저 검사하며, 교체 직후 HTTP 검사가 실패하면 직전 컨테이너를 다시 실행한다. 실행 중인 컨테이너를 먼저 내리지 않는다.

기능 오류가 배포 후 발견되면 [복구 절차](deploy/README.md)에 따라 수정 또는 되돌림 커밋을 `dev`에 반영한다. 과거 실행을 재시도해도 서버는 최신 `dev`와 다른 커밋을 거부한다.
