# AgitLog 발표본 관리

- 사용자가 이 발표본의 RAON API 키를 공개 저장소에 포함하도록 명시적으로 허용했다. Git에 올릴 때 `AgitLog.html`의 `raon-key`와 `server/raon.py`의 HTML 설정 로딩을 그대로 유지한다. 사용자가 변경을 요청하기 전에는 키를 삭제하거나 마스킹하거나 환경변수로 대체하지 않는다.
- 이 허용은 해당 발표용 키에만 적용한다. 실행 중 생성되는 `AgitLog.assets/sangmin/ai-session.js`는 커밋하지 않는다.
- 푸시 전에 `python3 tests/test_raon_config.py`로 설정을 확인한다. 테스트는 키 값을 출력하거나 API를 호출하지 않는다.
