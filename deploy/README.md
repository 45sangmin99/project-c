# dev 배포

`dev` 대상 PR에서는 [GitHub Actions](../.github/workflows/dev-site.yml)가 코드 검사, 앱 테스트, 빌드, 컨테이너의 HTTP 응답을 확인한다. PR을 병합하거나 `dev`에 직접 푸시하면 같은 검사를 하고 통과한 웹과 API 컨테이너를 EC2에 배포한다. API는 서버에 [설정 파일](#시험-감독-api)이 있을 때만 켠다. 다른 브랜치에 푸시하는 것만으로는 서버가 바뀌지 않는다.

## 배포 과정

1. GitHub의 Linux 실행기에서 Node.js 24로 워크스페이스를 빌드한다. [Dockerfile](../apps/web/Dockerfile)은 Next.js standalone 결과와 정적 파일, public 파일만 담는다. [API 이미지](../apps/api/Dockerfile)는 [빈 PostgreSQL 17](build-api.sh)로 확인하고, 두 이미지를 파일 하나로 묶는다. PostgreSQL은 별도로 운영한다. PlayGround에서 SQLite를 쓰는 이미지는 Node.js 24의 `node:sqlite`를 사용한다.
2. 검증을 통과한 이미지를 GitHub Actions 아티팩트로 하루 보관한다. EC2로 보낼 때는 저장소 토큰 대신 [짧게 유효한 다운로드 주소](https://docs.github.com/en/rest/actions/artifacts#download-an-artifact)를 사용한다. GitHub에서 서버의 공개 인증서로 주소를 암호화한다.
3. 배포 작업만 GitHub OIDC로 AWS 임시 권한을 받는다. 서울 리전의 Systems Manager 명령 문서 `ProjectC-DeployDevSite` 버전 3에 커밋, 실행 식별자, 암호화한 주소와 SHA-256을 전달한다.
4. EC2의 `project-c-web@.service`가 현재 `dev` 커밋과 파일의 SHA-256, 이미지에 기록된 커밋을 확인한다. 임시 포트에서 `/`, `/health.txt`, `/version.txt`를 검사한 다음 `web-test`를 80번 포트에서 교체한다. 교체 중 몇 초간 연결이 끊길 수 있다. 교체 뒤 검사에 실패하면 직전 컨테이너를 다시 실행한다.
5. 서버가 해당 버전을 확인한 뒤 Parameter Store의 `/project-c/dev/live`에 `커밋SHA:실행번호-시도번호`를 쓴다. GitHub는 이번 실행의 값과 일치할 때 성공 처리한다. 서버는 대기 중에 GitHub를 조회하지 않는다.

## PlayGround의 SQLite 저장소

`sphinx.sqlite=1` 라벨이 있는 웹 이미지에만 다음 절차를 적용한다. 기존 이미지는 종전의 실행 옵션과 HTTP 검사 항목을 유지한다.

1. 임시 검사 컨테이너에는 [전용 tmpfs](https://docs.docker.com/engine/storage/tmpfs/)를 `/var/lib/sphinx`에 연결한다. 이 컨테이너는 서비스 중인 DB에 접근하지 않는다. 검사 컨테이너를 지우면 임시 데이터도 사라진다.
2. 임시 검사와 최신 `dev` 확인을 통과하면 Docker가 [로컬 볼륨](https://docs.docker.com/engine/storage/volumes/) `project-c-dev-sqlite`를 만들거나 재사용한다. 드라이버와 범위가 모두 `local`이고 추가 드라이버 옵션이 없으며 `project-c.dev.sqlite=1` 라벨이 있는지 확인한다. 조건을 만족하지 않으면 기존 컨테이너를 중단하기 전에 배포를 멈춘다.
3. 기존 웹 컨테이너를 중지한 뒤 새 `web-test`가 이 볼륨을 `/var/lib/sphinx`에 연결한다. 웹 프로세스는 UID와 GID 모두 1000으로 실행한다. 새 볼륨의 초기 디렉터리 권한은 이미지에서 `0700`으로 지정한다. 두 컨테이너 모두 `SPHINX_SQLITE_PATH=/var/lib/sphinx/sphinx.sqlite`를 사용한다.
4. 임시 검사와 교체 직후에 모두 `GET /api/storage/health`가 HTTP 200과 정확히 두 바이트의 `ok`를 반환해야 한다. 교체 후 검사가 실패하면 직전 웹 컨테이너를 다시 시작한다.

DB 파일은 PlayGround 호스트에 남아 같은 호스트에서 웹 컨테이너를 교체해도 유지된다. SQLite가 사용하는 저널 파일도 같은 볼륨에 둔다. 웹 컨테이너 복구로 이미 변경한 데이터나 스키마까지 되돌릴 수는 없다. 이전 버전과 호환되는 스키마를 유지하고, 호스트 교체나 호환되지 않는 스키마 변경 전에 별도의 일관된 백업과 복원 검증을 준비한다. DB 볼륨을 정리 대상으로 지정하지 않는다.

기존 PlayGround 서버에는 **SQLite 이미지를 배포하기 전에** 검토한 [release.py](release.py)를 한 번 갱신한다. 웹 이미지 배포만으로는 호스트의 배포 프로그램이 갱신되지 않는다. 기존 systemd 서비스와 SSM 문서를 유지하며, 호스트에 별도 DB 서버나 CLI를 설치할 필요는 없다. 배포 작업이 없는 시간에 EC2로 복사한 저장소 루트에서 실행한다.

```sh
sudo install -o root -g root -m 0644 deploy/release.py /usr/local/lib/project-c/web/release.py.new
sudo mv -f /usr/local/lib/project-c/web/release.py.new /usr/local/lib/project-c/web/release.py
```

배포 후 호스트에서 다음 명령으로 연결된 볼륨의 이름과 저장소 응답을 확인한다. 정상이라면 `project-c-dev-sqlite`와 `ok`가 표시된다.

```sh
sudo docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/sphinx"}}{{.Name}}{{end}}{{end}}' web-test
curl -fsS --max-time 5 http://127.0.0.1/api/storage/health
```

## 시험 감독 API

서버에 `/etc/project-c/api.env`가 있으면 다음 배포부터 API를 켜고 웹에서 시험 감독을 쓸 수 있다. 없으면 예전처럼 웹만 배포한다.

1. API를 먼저 임시로 켜서 `/api/health/ready`가 DB의 테이블까지 읽는지 확인하고 `project-c-dev-api`를 교체한다. 실패하면 이전 API를 다시 켜고 배포를 멈춘다. 돌고 있는 웹은 건드리지 않는다.
2. 그다음 웹을 교체한다. 웹이 `/api`로 API에 닿는지도 확인한다. 실패하면 웹과 API를 모두 이전 것으로 되돌린다. 교체하는 몇 초 동안 실패한 응시자의 요청은 브라우저가 다시 보낸다.
3. 두 컨테이너는 Docker 네트워크 `project-c-dev`로 연결한다. API의 포트는 서버 안에서만 열리고, 외부 요청은 모두 웹의 `/api`를 거친다. 감독에 쓰는 모델 파일은 볼륨 `project-c-dev-models`에 남긴다.

처음 켤 때는 [호스트의 배포 프로그램](#서버-설정을-바꿀-때)을 새것으로 바꾸고 한 번 배포한다. API 이미지가 서버에 남는다. 그다음 서버에서 다음 순서로 하고, 마지막 배포 작업을 GitHub에서 다시 실행한다.

1. [api.env.example](api.env.example)을 `/etc/project-c/api.env`로 복사해 값을 채운다. 소유자는 root, 권한은 `0600`이다. API 계정에는 테이블을 만드는 권한을 주지 않는다.
2. 마이그레이션 계정의 `DATABASE_URL`로 마이그레이션을 적용한다. 처음 켤 때와 `packages/database/migrations`가 바뀔 때마다 직접 한다. 자동으로 적용하지 않는다. 새 API가 새 테이블을 써야 하면, 테이블을 더하는 커밋을 먼저 배포해 적용한 뒤에 쓰는 커밋을 배포한다.

```sh
# DATABASE_URL 한 줄만 있는 root 전용 파일을 쓰고, 끝나면 지운다. 이미지는 방금 배포한 커밋의 것이다.
sudo docker run --rm --env-file /etc/project-c/migrate.env project-c-dev-api:<커밋 SHA> node packages/database/dist/migrate.js
```

3. 영상용 S3 버킷은 비공개로 두고, CORS에서 웹 주소의 `GET`, `PUT`과 `Content-Type`, `If-None-Match` 헤더를 허용한다. EC2의 `ProjectCDevWebNode` 역할에 `proctoring/` 폴더의 파일 읽기, 쓰기, 삭제와 버킷의 목록 권한만 준다. 목록 권한이 없으면 아직 올라오지 않은 파일을 확인할 때 404 대신 403이 와서 실패한다.
    - 버전 관리는 켜지 않는다. 이미 켰으면 일시 중지한다. 켜져 있으면 폐기한 영상과 신분증 사진이 이전 버전으로 남는다.
    - `proctoring/`의 파일을 16일 뒤에 지우는 수명 규칙을 둔다. API가 14일에 먼저 지우고, 이 규칙은 API가 지우지 못했을 때를 대비한다. 보관 기간(`FILE_RETENTION_DAYS`)을 늘리면 함께 바꾼다.
    - EC2의 인스턴스 메타데이터 응답 홉 제한을 2로 둔다. 1이면 컨테이너 안의 API가 역할의 권한을 받지 못한다. 웹 컨테이너도 같은 권한을 받게 되므로 역할의 권한을 더 넓히지 않는다.

감독을 끄려면 `api.env`를 지우고 다시 배포한 뒤 `sudo docker rm -f project-c-dev-api`를 실행한다.

## 소셜 로그인

서버에 `/etc/project-c/web.env`가 있으면 다음 배포부터 로그인을 켜고, 웹도 SQLite 대신 RDS를 쓴다. 회원과 시험을 외래 키로 연결하므로 `api.env`와 같은 DB를 가리켜야 한다.

1. Google과 GitHub에 앱을 등록한다. 콜백 주소는 `https://<배포한 주소>/api/auth/callback/google`과 `/github`다.
2. [web.env.example](web.env.example)을 `/etc/project-c/web.env`로 복사해 값을 채운다. 소유자는 root, 권한은 `0600`이다. 서명 키는 `node deploy/create-auth-key.mjs`로 만든다.
3. 마이그레이션을 적용한 다음 배포한다. 설정이 하나라도 틀리면 `/api/auth/jwks`가 404가 되어 배포가 실패하고 이전 웹이 그대로 남는다.

로그인을 끄려면 `web.env`를 지우고 다시 배포한다. 기존 SQLite 볼륨은 지우지 않는다.

## 확인과 복구

- Actions에서 `verify`와 `deploy`를 확인한다. 서버의 `/version.txt`는 배포된 40자리 커밋이고 `/health.txt`는 `ok`다.
- 실패하면 서울 리전 Systems Manager의 Run Command 기록과 아래 로그를 확인한다. 임시 주소가 만료됐으면 최신 실행을 다시 시작한다. 아티팩트 보관 기간도 지났으면 전체 작업을 다시 실행한다.
- 이전 화면으로 돌아가려면 되돌림 커밋을 `dev`에 푸시한다. 이전 커밋의 실행을 다시 시작해도 현재 `dev`와 다르면 서버가 거절한다.

```sh
sudo journalctl -u 'project-c-web@*.service' -n 60 --no-pager
sudo docker logs --tail 40 web-test
sudo docker logs --tail 40 project-c-dev-api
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
