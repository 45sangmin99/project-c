# AgitLog 발표 데모

`AgitLog.html`을 브라우저에서 열면 됩니다. 발표 자료와 `AgitLog.assets` 폴더를 함께 두세요. 6페이지에서 제주 여행과 게임 라운지의 음성 대화록과 RAON 개인 채팅을 시연할 수 있습니다.

## 선택 사항

실제 모델에 질문하려면 macOS에서 Python 3을 준비한 뒤 이 폴더에서 `./AgitLog\ 실행.command`를 실행하세요. 로컬 서버는 127.0.0.1의 17863 포트를 사용합니다. 모델에 보내는 질문에는 대화 내용이 포함될 수 있습니다. 발표용 RAON API 키는 소유자가 공개를 허용했으며 `AgitLog.html`의 `raon-key`에 포함됩니다. 서버가 이 값을 직접 읽습니다. 실행 시 생성되는 세션 파일은 Git에서 제외합니다.

## 공통 UI 확인

방별 대화와 추천 질문은 `AgitLog.assets/sangmin/presentation.js`의 `roomFeeds`에서 관리합니다. 대화록은 `room-ai.js`에서 한 번만 렌더링합니다. 방에 따라 레이아웃이나 스크롤 코드를 복제하지 마세요.

Node.js에서 Playwright를 불러올 수 있고 Chrome이 설치된 환경에서 다음 명령으로 두 화면의 배치와 상호작용을 비교할 수 있습니다.

```sh
node AgitLog.assets/sangmin/tests/room-ui.cjs
```

키 포함 여부와 서버의 설정 로딩은 `python3 tests/test_raon_config.py`로 확인합니다.
