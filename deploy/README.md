# dev 테스트 서버 배포

`dev`에 푸시하면 GitHub Actions의 **Verify and deploy dev site**가 테스트와 정적 파일 검사를 실행합니다. 검사에 성공한 경우에만 별도 배포 작업이 GitHub OIDC로 AWS 임시 권한을 받고, 서울 리전의 Systems Manager Run Command에 커밋 SHA를 전달합니다. EC2는 대기 중 GitHub를 주기적으로 조회하지 않습니다.

## 동작 확인

- GitHub Actions의 `verify`와 `deploy` 결과를 확인합니다. 배포 작업 중에만 서버의 `/version.txt`를 조회해서 푸시한 SHA와 비교합니다. `/health.txt`는 웹 서버 상태를 확인하는 용도입니다.
- EC2의 `projectc-web` 배포 계정으로 실행되는 프로그램이 GitHub에서 해당 커밋의 ZIP을 받고 배포 직전에 현재 `dev`와 일치하는지 검사합니다. 이전 워크플로를 재실행해도 오래된 화면으로 돌아가지 않습니다. 변경 내용을 되돌리려면 되돌림 커밋을 `dev`에 푸시합니다.
- `index.html` 및 참조하는 JS, CSS, 번들 폰트와 라이선스만 게시합니다. 로컬 RAON 서버, 환경 변수, 배포 스크립트는 웹 루트에 복사하지 않습니다. 이 구성에서는 공개 GitHub 저장소와 외부에서 접근할 수 있는 테스트 사이트가 필요합니다.
- 실패하면 서울 리전의 Systems Manager → Run Command → 명령 기록에서 `ProjectC-DeployDevSite`를 확인합니다. EC2에서 다음으로 배포 로그를 조회할 수 있습니다.

```sh
sudo journalctl -u 'project-c-release@*.service' -n 30 --no-pager
```

## 환경 설정

- GitHub Actions 저장소 변수는 `PROJECT_C_DEV_ROLE_ARN`, `PROJECT_C_DEV_INSTANCE_ID`, `PROJECT_C_DEV_SITE_URL`입니다. EC2 주소가 바뀌면 마지막 값을 갱신해야 합니다.
- `ProjectCDevDeploy` IAM 역할은 이 저장소의 `dev` OIDC 주체만 신뢰합니다. 허용 권한은 대상 EC2에 지정한 SSM 문서로 명령을 보내는 `ssm:SendCommand`입니다. 인스턴스를 교체할 때는 역할의 대상 인스턴스 ARN도 변경합니다.
- EC2에는 SSM 에이전트 통신용 인스턴스 프로필 `ProjectCDevWebNode`가 연결돼 있습니다. `ssm-document.json`은 서울 리전의 명령 문서 `ProjectC-DeployDevSite` 버전 1과 같습니다. 문서는 SHA만 받고 서버에 설치된 서비스만 시작합니다.
- Amazon Linux에서 Docker 컨테이너 `web-test`가 `/opt/web-test`를 웹 루트로 씁니다. 서버 배포 프로그램은 자동 갱신하지 않습니다. 변경 시 검토한 `deploy` 디렉터리를 EC2에 복사하고 그 안에서 다음을 실행합니다.

```sh
python3 -B test_sync.py
sudo bash install.sh
```

기존 타이머 방식에서 전환할 때는 새 배포 성공을 확인한 뒤 `sudo systemctl disable --now project-c-dev.timer`로 주기적 조회를 중지합니다.
