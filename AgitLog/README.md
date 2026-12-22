# AgitLog 발표 데모

`AgitLog.html`을 브라우저에서 열면 됩니다. 발표 자료와 `AgitLog.assets` 폴더를 함께 두세요. 7페이지에 기존 앱을 사용하는 제품팀 협업 시연이 있습니다. 좌우 방향키로 21개 장면을 넘기세요. 대화, AI 답변, GitHub 기록, 제품 데이터와 예약은 미리 구성한 시연용 예시입니다. 실제 외부 서비스에 전송되지 않습니다. 데이터와 시연 순서는 `AgitLog.assets/sangmin/product-demo.js`에 있습니다.

## 통계학 과제 데모

`AgitLog.assets/sangmin/index.html#/server/room-6`에서 통계학 3조 과제 회의가 열립니다. 설문 파일을 정리하느라 회의를 놓친 Alex가 RAON에게 “회의 요약해 줘”, “왜 중앙값으로 바꿨어?”, “내가 할 일은?”을 묻습니다. 답변 아래 발언 시각을 누르면 원문을 확인할 수 있습니다. 회의록에서 20시 그래프 공유와 21시 리허설을 확인합니다. 통학 시간 수치는 시연용 가상 자료이며 추천 질문은 미리 작성된 답변을 사용합니다.

## 선택 사항

실제 모델에 질문하려면 macOS에서 Python 3을 준비한 뒤 이 폴더에서 `./AgitLog\ 실행.command`를 실행하세요. 로컬 서버는 127.0.0.1의 17863 포트를 사용합니다. 모델에 보내는 질문에는 대화 내용이 포함될 수 있습니다. 발표용 RAON API 키는 소유자가 공개를 허용했으며 `AgitLog.html`의 `raon-key`에 포함됩니다. 서버가 이 값을 직접 읽습니다. 실행 시 생성되는 세션 파일은 Git에서 제외합니다.

## 공통 UI 확인

팀 과제 대화와 답변은 `AgitLog.assets/sangmin/assignment.js`에서, 방별 대화 연결과 추천 질문은 `AgitLog.assets/sangmin/presentation.js`의 `roomFeeds`에서 관리합니다. 대화록은 `room-ai.js`에서 한 번만 렌더링합니다. 방에 따라 레이아웃이나 스크롤 코드를 복제하지 마세요.

Node.js에서 Playwright를 불러올 수 있고 Chrome이 설치된 환경에서 다음 명령으로 두 화면의 배치와 상호작용을 비교할 수 있습니다.

```sh
node AgitLog.assets/sangmin/tests/room-ui.cjs
```

키 포함 여부와 서버의 설정 로딩은 `python3 tests/test_raon_config.py`로 확인합니다.
