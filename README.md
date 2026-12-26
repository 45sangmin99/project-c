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
| `npm run db:up` | 로컬 PostgreSQL과 영상 저장소 시작 |
| `npm run db:migrate` | 마이그레이션 적용. 첫 테이블을 만든 뒤부터 쓴다 |
| `npm run db:generate` | 테이블 정의(`src/schema`)를 고친 뒤 마이그레이션 생성. 생긴 파일도 함께 커밋한다 |
| `npm run test:db` | 실제 PostgreSQL과 영상 저장소를 쓰는 테스트. `db:up`과 `db:migrate`를 먼저 실행한다 |

### 얼굴과 물건 찾기

`apps/api/src/vision`은 사진에서 얼굴 수를 세고 책상 위 물건을 찾는다. 사진을 외부로 보내지 않고 API 서버에서 처리한다.

- 모델(약 620MB)은 처음 쓸 때 `apps/api/.local/models`에 받는다. 다른 폴더에 두려면 `MODELS_DIR`에 절대 경로를 넣는다.
- 물건을 찾는 동안 메모리를 약 3GB 쓴다.
- `npm run test:vision -w @project-c/api`는 실제 모델로 예시 사진을 확인한다. 모델을 받아야 하므로 `test:apps`와 `test:db`에는 들어 있지 않다.

### 시험 감독

응시자의 화면, 웹캠, 휴대폰으로 찍은 옆모습을 녹화하고, 시작하기 전에 얼굴 사진, 가린 신분증, 책상과 휴대폰 배치 사진을 받아 지원자 상세 화면에서 보여 준다. 로컬에서는 바로 쓸 수 있고, `npm run db:up`, `npm run db:migrate`, `npm run dev:api`, `npm run dev:web`이 필요하다.

- 브라우저는 `localhost`나 HTTPS에서만 카메라를 연다. 배포한 웹은 HTTP이고 API 서버도 없으므로 감독이 꺼져 있다. 준비되면 `PROCTORING=on`으로 빌드하고 실행한다.
- 영상은 로컬 저장소에 둔다. S3에 저장하려면 `apps/api/env.local.example`을 `apps/api/.env.local`로 복사해 값을 채운다. 브라우저가 S3로 바로 올리므로 버킷의 CORS에서 화면 주소의 `GET`과 `PUT`, `Content-Type`과 `If-None-Match` 헤더를 허용한다. 감독을 지운 직후에 늦게 올라온 파일이 남을 수 있으므로, `proctoring/` 아래의 파일을 120일 뒤에 지우는 수명 주기 규칙도 함께 둔다.
- 휴대폰은 준비 화면의 QR 코드로 연결한다. 앱은 설치하지 않는다. 기업 시험은 휴대폰을 연결해야 시작할 수 있고, 연습에서는 건너뛸 수 있다.
- 얼굴 사진은 컴퓨터의 웹캠으로, 신분증(주민등록증, 운전면허증)은 휴대폰으로 찍는다. 기업 시험은 둘 다 있어야 시작할 수 있고, 연습에서는 건너뛸 수 있다. 다시 찍으면 마지막 사진만 남고, 시작한 뒤에는 바꿀 수 없다. 같은 사람인지는 담당자가 눈으로 비교한다.
- **신분증 원본은 휴대폰 밖으로 나가지 않는다.** 찍는 순간 주민등록번호 뒷부분, 주소, 발급일, 발급기관을 검게 칠하고, 운전면허증은 면허번호와 암호일련번호도 칠한다. 응시자가 확인하고 손가락으로 더 가린 다음 그 픽셀로 새로 만든 JPEG만 올린다. 가릴 자리는 `apps/web/src/components/proctoring/identity/id-card-layout.ts`에 있다. 카드가 틀에서 상하좌우로 5%씩 벗어나도 가려지지만, 더 벗어나거나 거꾸로 찍으면 덜 가려질 수 있고, 서버는 받은 이미지가 가려졌는지 확인할 수 없다. 응시자의 확인에 기댄다.
- 신분증을 꺼낸 뒤에는 응시자가 치웠다고 눌러야 휴대폰이 녹화할 수 있다. 그 전에는 기업 시험을 시작할 수 없다.
- 신분증 다음에는 휴대폰으로 책상을 확인한다. 치운 물건을 하나씩 체크하고, 책상과 주변을 10초 동안 찍고, 책상 사진을 올린다. 그다음 모니터, 상반신, 손이 함께 나오게 휴대폰을 옆에 세우고 사진을 찍는다. 세운 뒤에는 화면이 보이지 않으므로 휴대폰의 타이머나 컴퓨터의 버튼으로 찍고, 결과는 두 화면에 모두 나온다. 기업 시험은 모두 마쳐야 시작할 수 있고, 연습에서는 건너뛸 수 있다. 휴대폰을 바꾸면 배치를 다시 확인한다.
- **책상과 배치 사진에서 물건을 찾는 모델은 자주 틀리므로 결과로 시작을 막지 않는다.** 응시자는 찾은 물건을 치우고 다시 찍거나, "없는 물건입니다"를 골라 넘어간다. 배치는 응시자가 사진을 보고 "모두 보입니다"를 누른다. 담당자는 사진, 찾은 것, 응시자의 답을 함께 본다. 물건의 이름과 기준 점수는 `apps/api/src/vision/desk-objects.ts`, `apps/api/src/vision/placement-parts.ts`, `apps/api/src/proctoring/photos/photo-check.ts`에 있다.
- 사진은 외부로 보내지 않고 API 서버에서 확인한다. API 서버는 켜질 때 모델(614MB)을 받아 두며, 확인할 때 메모리를 약 3GB 쓴다. 한 번에 한 장씩 처리하고, 올린 지 30초가 지나거나 모델을 쓸 수 없으면 "확인하지 못함"으로 남기고 넘어간다. 모델을 두는 곳은 `MODELS_DIR`로 바꿀 수 있다.
- 신분증 기능을 확인할 때는 실제 신분증 대신 직접 그린 견본을 쓴다.
- 실제 휴대폰으로 확인하려면 HTTPS 주소와 S3가 필요하다. 휴대폰에서는 `localhost`와 로컬 저장소를 열 수 없다. S3를 설정한 뒤 `cloudflared tunnel --url http://localhost:3000`이 알려 주는 주소로 컴퓨터에서 응시하면 QR 코드에도 그 주소가 들어간다. S3의 CORS에도 이 주소를 넣는다. 주소를 아는 사람은 누구나 열 수 있으므로 확인할 때만 켠다.
- 담당자 로그인이 없어, 지원자의 영상과 사진은 API 서버와 같은 컴퓨터에서만 볼 수 있다.

감독 기록에는 자동으로 찾은 의심 장면이 함께 나온다. 담당자는 장면마다 "문제 없음"이나 "의심됨"을 고른다. 응시자에게도 화면 맨 위에 짧게 알린다.

| 장면 | 기준 | 확인하는 곳 |
|---|---|---|
| 창 이탈 | 3초 넘게 작업 화면 밖 | 브라우저 |
| 모니터 추가 | 연결되면 바로 | 브라우저 |
| 얼굴 없음 | 10초 넘게 안 보임 | API 서버 |
| 두 명 이상 | 3초 넘게 보임 | API 서버 |
| 녹화 끊김 | 화면, 웹캠, 휴대폰 중 하나라도 영상이 빔 | API 서버 |

- 얼굴을 세려면 API 서버에 `ffmpeg`가 있어야 한다. macOS는 `brew install ffmpeg`, Ubuntu는 `sudo apt install ffmpeg`, Windows는 `winget install ffmpeg`로 설치한다. `ffmpeg`나 얼굴 모델이 없어도 API는 켜지고, 세지 않는다고 로그에 한 번 적는다. 설치하면 5분 안에 밀린 영상부터 센다.
- 세지 못한 구간은 "얼굴 없음"과 구별해 보여 준다. 올라온 지 2분까지는 "확인 대기 중", 그 뒤에도 세지 못했거나 영상을 읽을 수 없으면 "확인하지 못함"이다. 포스터나 화면 속 얼굴도 사람으로 센다.
- DB에는 벗어난 시각과 1초마다 센 얼굴 수만 저장하고, 장면은 읽을 때 계산한다. 기준은 `apps/api/src/proctoring/flags/find-flags.ts`에 있고, 바꿔도 영상을 다시 분석하지 않는다. 늦게 온 영상으로 장면이 길어지거나 짧아지거나 합쳐지거나 나뉘어도, 판단할 때의 구간과 겹치면 판단을 이어받는다. 합쳐진 판단이 다르면 "의심됨"을 남긴다.
- 오탐률(판단한 장면 중 "문제 없음"의 비율)은 `GET /api/proctoring/flags/false-positive-rates`로 본다. 지금 기준으로도 장면인 것만 세고, 판단한 장면이 없는 종류는 `null`이다.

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
