# Sphinx 지원자 API

기업 채용 관리 화면에서 로그인한 사용자가 공고 한 건의 지원자를 가져오고 서류 합격자를 이동하는 API다. 평가 초대나 메일 발송은 포함하지 않는다.

## 주소와 인증

기준 경로는 `/api/company/recruiting/{org}/jobs/{jobId}/applicants`다. 두 경로 변수는 기업과 공고의 UUID다. 채용 관리 → 공고 → 지원자 등록 → API 연동에서 해당 경로를 확인한다.

| 메서드 | 기준 경로 뒤에 붙일 값 | 용도 | 권한 |
|---|---|---|---|
| GET | 없음 또는 `?after={uuid}` | 지원자 조회 | 기업 소속 담당자 |
| POST | `/imports?dryRun=true` | 미리보기 | 공고 담당자 |
| POST | `/imports?dryRun=false` | 등록 확정 | 공고 담당자 |
| PATCH | 없음 | 서류 → AI 평가 | 공고 담당자 |
| POST | `/removals` | 선택·전체 삭제 미리보기와 확정 | 공고 담당자 |

- 같은 사이트에서 로그인한 세션 쿠키를 사용한다. HTTPS는 `__Host-sphinx-access`, 로컬은 `sphinx-access`다. 브라우저가 쿠키를 전송한다. 세션을 복사해 외부 ATS에 보관하지 않는다. 서버 간 API 키 발급은 지원하지 않는다.
- POST와 PATCH에는 `X-Sphinx-Request: hiring`이 필요하다. 이 값은 요청 구분용이며 권한은 서버가 세션으로 검사한다.
- 기업 소속 평가자는 조회만 가능하다. 담당자와 평가자가 같으면 담당자 권한을 적용한다. 서비스 관리자도 기업 소속 검사를 거친다.
- 신규 공고의 담당자를 생략하면 생성자가 맡는다. 이전 공고에 담당자가 없으면 해당 기업의 유일한 소속 사용자만 변경할 수 있다. 소속자가 여러 명이면 담당자 지정 전까지 변경이 차단된다.
- 마감된 공고는 조회만 가능하다. 등록과 이동은 지원자별로 작업자와 시각을 활동 기록에 남긴다. 미리보기는 기록을 만들지 않는다.

## 1. 파일 검증과 등록

첫 전형이 서류인 공고에 최대 5,000건, 본문 1 MiB까지 한 번에 요청한다. 압축하지 않는다. CSV는 multipart 없이 UTF-8 파일 자체를 본문으로 보낸다. BOM을 허용한다. 첫 행은 아래 열 이름과 순서를 지킨다. 쉼표가 포함된 값은 큰따옴표로 감싼다.

~~~csv
이름,이메일,지원 직무,서류 평가 점수
김민준,minjun@example.invalid,백엔드,87
이서연,seoyeon@example.invalid,"데이터, 플랫폼",72
~~~

JSON 요청은 `Content-Type: application/json`으로 같은 경로에 배열을 보낸다.

~~~json
[{"name":"김민준","email":"minjun@example.invalid","position":"백엔드","screeningScore":87}]
~~~

| 필수 키 | 검증 |
|---|---|
| name, position | 공백 제거 후 각각 1~80자. 제어 문자와 =, +, -, @로 시작하는 값 금지 |
| email | 유효한 이메일 최대 254자. 앞뒤 공백을 제거하고 소문자로 비교. 공고 내 중복 금지 |
| screeningScore | 0~100 정수. CSV는 숫자 1~3자리. JSON은 수치형 |

점수는 전달받은 서류 점수다. 이 API는 점수를 계산하지 않는다. 빈 점수, 추가 JSON 키, 전형이나 담당자를 임의 지정하는 필드는 허용하지 않는다.

다음 예시는 로그인된 웹 앱의 파일 선택 핸들러에서 사용한다. base는 해당 공고의 기준 경로, file은 선택한 File이다.

~~~js
async function importCsv(base, file, dryRun) {
  const res = await fetch(base + '/imports?dryRun=' + dryRun, {
    method: 'POST',
    headers: {'Content-Type': 'text/csv', 'X-Sphinx-Request': 'hiring'},
    body: file
  })
  if (!res.ok) throw new Error('등록 요청 실패 ' + res.status)
  return res.json()
}
const preview = await importCsv(base, file, true)
// 오류가 없고 담당자가 확인한 뒤 같은 파일로 importCsv(base, file, false) 호출
~~~

미리보기 성공 응답은 HTTP 200이다. 행 오류가 있어도 파싱이 가능하면 미리보기는 200으로 반환한다.

~~~json
{"total":2,"inserted":0,"errorCount":1,"errors":[{"row":2,"field":"duplicate"}],"sample":[{"name":"김민준","position":"백엔드","screeningScore":87}]}
~~~

- total은 빈 행과 헤더를 제외한 데이터 수다. row는 첫 데이터가 1이다. sample은 형식 검사를 통과한 최대 3건이다.
- errorCount는 오류 행 수다. errors는 앞 50건까지 반환한다. field는 입력 키, record(레코드 형식), duplicate(본문 내 중복), existing(공고 내 중복) 중 하나다.
- 확정 시 다시 검증한다. 한 건이라도 실패하면 전체를 취소한다. 성공하면 inserted와 total이 같다. 기존 지원자를 덮어쓰지 않는다. 응답이 끊기면 GET으로 먼저 확인한다.

## 2. 조회와 점수 기준 선택

GET은 UUID 오름차순으로 최대 200명을 반환한다. next가 null이 될 때까지 ?after=next로 다음 페이지를 읽는다. 기존 직접 등록자는 position이 빈 문자열이고 screeningScore가 null일 수 있다.

~~~json
{"items":[{"id":"00000000-0000-4000-8000-000000000001","name":"김민준","email":"minjun@example.invalid","position":"백엔드","screeningScore":87,"stage":"서류"}],"next":null}
~~~

~~~js
const personIds = []
let after = null
do {
  const res = await fetch(base + (after ? '?after=' + after : ''))
  if (!res.ok) throw new Error('조회 실패 ' + res.status)
  const page = await res.json()
  for (const p of page.items) {
    if (p.stage === '서류' && p.screeningScore != null && p.screeningScore >= 73) {
      personIds.push(p.id)
    }
  }
  after = page.next
} while (after)
~~~

## 3. 선택한 지원자 이동

담당자가 대상자를 확인한 후에만 PATCH를 보낸다. 서류, AI 평가가 첫 두 전형인 공고에 한한다. 중복 없는 UUID 1~5,000개를 전달한다.

~~~js
const result = await fetch(base, {
  method: 'PATCH',
  headers: {'Content-Type': 'application/json', 'X-Sphinx-Request': 'hiring'},
  body: JSON.stringify({from: '서류', to: 'AI 평가', personIds})
})
if (!result.ok) throw new Error('전형 이동 실패 ' + result.status)
~~~

HTTP 200 응답 예시는 `{"moved":986}`이다. 대상이 다른 공고에 속하거나 이미 이동했거나 응시 초대에 연결됐으면 모두 취소한다. 재시도 전 대상 목록을 다시 조회한다.

## 4. 공고별 지원자 정리

`POST /removals`에 `Content-Type: application/json`과 `X-Sphinx-Request: hiring`을 보낸다. 주소에 쿼리 파라미터를 붙이지 않는다. 두 요청 모두 로그인, 기업 소속, 현재 공고 담당자와 마감 여부를 검사한다.

**미리보기** — 다음 중 한 가지 본문을 보낸다. confirmation을 생략하면 데이터를 지우지 않는다.

~~~json
{"scope":"selected","personIds":["00000000-0000-4000-8000-000000000001"]}
~~~

~~~json
{"scope":"all"}
~~~

- selected는 한 공고 안에서 중복 없는 UUID 1~5,000개를 받는다. 다른 공고의 ID나 없는 ID가 섞이면 전체 요청을 거절한다.
- all은 공고에 저장된 전형 전체가 대상이다. 화면의 검색어, 점수 필터, 페이지, 불합격 숨김은 적용되지 않는다. personIds를 함께 보내면 400이다.
- 초대나 체험 기록이 연결된 지원자와 그 활동 기록은 보존한다. 나머지는 **지원자와 메모 등 활동 기록이 함께 영구 삭제**된다. 공고와 시험은 유지된다. 브라우저에서만 생성한 시연 카드는 대상에 포함되지 않는다.

응답 예시에서 snapshot은 설명용 값이다. 호출할 때는 방금 받은 값을 사용한다.

~~~json
{"total":4165,"protected":2,"count":4163,"deleted":0,"snapshot":"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"}
~~~

**확정** — 공고명, 전체 인원(total), 보호 인원(protected), 삭제 예정 인원(count)을 확인한다. count가 0이면 종료한다. 담당자가 승인한 경우에만 같은 경로에 같은 범위와 confirmation을 보낸다. selected인 경우 personIds도 그대로 포함한다.

~~~json
{"scope":"all","confirmation":{"count":4163,"snapshot":"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"}}
~~~

성공하면 deleted가 실제 삭제 수다. 대상이나 전형 정보가 바뀌었거나 확인값이 일치하지 않으면 409로 전체 취소한다. 응답이 끊기면 자동 재시도하지 말고 조회 후 미리보기부터 다시 진행한다. 삭제 로그에는 기업, 공고, 작업자 ID, 범위와 건수만 기록한다.

## 오류 처리

| 상태 | 의미와 조치 |
|---|---|
| 400 | UUID, 쿼리, 본문, 헤더 행, 행 개수 또는 필드 오류. dryRun은 true 또는 false로 명시한다. |
| 401 | 로그인 필요. 다시 로그인한다. |
| 403 | 담당자 또는 요청 헤더 확인. 평가자는 등록과 이동을 할 수 없다. |
| 404 | 소속 기업이나 공고 확인 불가. 다른 기업의 공고 존재 여부를 제공하지 않는다. |
| 409 | 중복, 마감, 전형 순서 또는 대상 상태 충돌. 새로 조회한 뒤 다시 선택한다. |
| 413 | 본문을 1 MiB 이하로 나눈다. 분할한 요청은 서로 독립적으로 저장된다. |
| 415 | 등록은 text/csv 또는 application/json, 이동과 삭제는 application/json으로 전송한다. |
| 5xx | 처리 결과를 조회한 뒤 재시도한다. 오류 보고에 개인정보나 쿠키를 포함하지 않는다. |

등록 확정의 행 오류는 미리보기와 같은 보고서 형식이다. 그 밖의 오류는 상태 코드를 먼저 확인한다. 예를 들어 권한이 없으면 `{"statusCode":403,"message":"공고 담당자만 변경할 수 있습니다.","error":"Forbidden"}`이 반환될 수 있다.

개발 환경에서 API_DOCS=true로 API를 실행하면 /api/docs에서 OpenAPI 명세를 확인할 수 있다. 운영에서는 이 설정을 끈다.
