# dev 웹 배포

`dev` 대상 PR에서는 [GitHub Actions](../.github/workflows/dev-site.yml)가 코드 검사, 앱 테스트, 빌드, 컨테이너의 HTTP 응답을 확인한다. PR을 병합하거나 `dev`에 직접 푸시하면 같은 검사를 하고 통과한 웹 컨테이너를 EC2에 배포한다. 다른 브랜치에 푸시하는 것만으로는 서버가 바뀌지 않는다.

## 배포 과정

1. GitHub의 Linux 실행기에서 Node.js 24로 워크스페이스를 빌드한다. [Dockerfile](../apps/web/Dockerfile)은 Next.js standalone 결과와 정적 파일, public 파일만 담는다. API와 DB는 함께 배포하지 않는다.
2. 검증을 통과한 이미지를 GitHub Actions 아티팩트로 하루 보관한다. EC2로 보낼 때는 저장소 토큰 대신 [짧게 유효한 다운로드 주소](https://docs.github.com/en/rest/actions/artifacts#download-an-artifact)를 사용한다. GitHub에서 서버의 공개 인증서로 주소를 암호화한다.
3. 배포 작업만 GitHub OIDC로 AWS 임시 권한을 받는다. 서울 리전의 Systems Manager 명령 문서 `ProjectC-DeployDevSite` 버전 3에 커밋, 실행 식별자, 암호화한 주소와 SHA-256을 전달한다.
4. EC2의 `project-c-web@.service`가 현재 `dev` 커밋과 파일의 SHA-256, 이미지에 기록된 커밋을 확인한다. 임시 포트에서 `/`, `/health.txt`, `/version.txt`를 검사한 다음 `web-test`를 80번 포트에서 교체한다. 교체 중 몇 초간 연결이 끊길 수 있다. 교체 뒤 검사에 실패하면 직전 컨테이너를 다시 실행한다.
5. 서버가 해당 버전을 확인한 뒤 Parameter Store의 `/project-c/dev/live`에 `커밋SHA:실행번호-시도번호`를 쓴다. GitHub는 이번 실행의 값과 일치할 때 성공 처리한다. 서버는 대기 중에 GitHub를 조회하지 않는다.

## 확인과 복구

- Actions에서 `verify`와 `deploy`를 확인한다. 서버의 `/version.txt`는 배포된 40자리 커밋이고 `/health.txt`는 `ok`다.
- 실패하면 서울 리전 Systems Manager의 Run Command 기록과 아래 로그를 확인한다. 임시 주소가 만료됐으면 최신 실행을 다시 시작한다. 아티팩트 보관 기간도 지났으면 전체 작업을 다시 실행한다.
- 이전 화면으로 돌아가려면 되돌림 커밋을 `dev`에 푸시한다. 이전 커밋의 실행을 다시 시작해도 현재 `dev`와 다르면 서버가 거절한다.

```sh
sudo journalctl -u 'project-c-web@*.service' -n 60 --no-pager
sudo docker logs --tail 40 web-test
```

## 서버 설정을 바꿀 때

대상은 Docker와 SSM Agent가 실행 중인 Amazon Linux 2023 x86_64 서버다. 기존 80번 포트 컨테이너의 이름은 `web-test`다. 별도의 이미지 저장소는 쓰지 않는다.

- GitHub 저장소의 Actions 변수는 `PROJECT_C_DEV_ROLE_ARN`, `PROJECT_C_DEV_INSTANCE_ID`, `PROJECT_C_DEV_RECIPIENT`다. 마지막 값은 서버의 공개 인증서를 DER 형식으로 변환한 뒤 Base64로 인코딩한 문자열이다. 개인키는 EC2의 `/etc/project-c/recipient.key`에만 둔다.
- `ProjectCDevDeploy` 역할은 이 저장소의 `dev` 브랜치만 신뢰한다. 지정한 EC2와 명령 문서에 대한 `ssm:SendCommand`와 결과 항목 하나에 대한 `ssm:GetParameter`만 필요하다. EC2의 `ProjectCDevWebNode` 역할은 SSM Agent 통신과 결과 항목에 `ssm:PutParameter`를 수행한다.
- [명령 문서](ssm-document.json)를 수정하면 검토한 버전을 SSM에 등록하고 워크플로의 문서 버전도 맞춘다. EC2에 설치하는 코드도 검토 후 직접 갱신한다. 일반 웹 배포 때마다 설치할 필요는 없다.

```sh
# 저장소 루트에서 실행
python3 -B -m unittest discover -s deploy -p 'test_*.py'

# EC2에 검토한 deploy 디렉터리를 복사한 뒤 실행
sudo bash deploy/install.sh
```

설치 명령은 공개 인증서를 출력한다. 서버 교체나 인증서 갱신 시 GitHub의 `PROJECT_C_DEV_RECIPIENT`도 바꾼다. 인스턴스 교체 시에는 대상 인스턴스 변수와 IAM 정책의 대상 ARN도 갱신한다.
