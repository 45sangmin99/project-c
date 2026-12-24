# dev 테스트 서버 배포

`dev`에 푸시하면 GitHub Actions의 **Verify dev site**가 테스트와 정적 파일 검사를 실행합니다. EC2는 2분마다 해당 워크플로의 최신 푸시 결과를 확인합니다. 검사가 진행 중이거나 실패한 경우 현재 페이지를 유지합니다.

- 배포 여부는 서버의 `/version.txt`와 GitHub의 커밋 SHA를 비교해서 확인합니다. `/health.txt`는 웹 서버 상태 확인용입니다.
- `index.html`이 참조하는 JS와 CSS, 번들 폰트 및 라이선스만 배포합니다. 파일 경로가 바뀌거나 새 리소스를 추가하면 `sync.py`의 경로 검사와 파일 목록도 확인합니다.
- 로컬 RAON 서버와 환경 변수는 배포하지 않습니다. AI 기능은 로컬 실행 환경이 필요합니다.
- 공개 저장소의 GitHub API와 소스 ZIP을 이용합니다. 저장소를 비공개로 바꾸면 배포 설정도 변경해야 합니다.

## 서버 관리

Amazon Linux의 Docker 컨테이너 `web-test`가 `/opt/web-test`를 웹 루트로 사용하는 환경입니다. 최초 설치 또는 배포 스크립트 변경 시 검토한 `deploy` 디렉터리를 서버에 복사하고 그 안에서 다음을 실행합니다. 서버에서 배포 프로그램 자체는 자동 갱신되지 않습니다.

```sh
python3 -B test_sync.py
sudo bash install.sh
sudo systemctl start project-c-dev.service
systemctl list-timers project-c-dev.timer
sudo journalctl -u project-c-dev.service -n 20 --no-pager
```

자동 반영을 멈추려면 `sudo systemctl disable --now project-c-dev.timer`를 실행합니다. 이전 화면으로 되돌릴 때는 해당 변경을 되돌리는 커밋을 `dev`에 푸시하고 다시 검사합니다.
