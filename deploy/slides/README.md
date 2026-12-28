# 독립 발표장표 업데이트

개발 사이트와 같은 EC2에서 8080 포트로 제공하는 읽기 전용 발표 자료다. 이 디렉터리에는 배포 도구만 둔다. HTML 원본, 편집 이력, 백업, 인증서, 접속 키를 Git에 추가하지 않는다. 웹 배포 워크플로에서는 이 작업을 실행하지 않는다.

## 전제 조건

- 기존 `sphinx-assessment-slides` 컨테이너와 `/opt/sphinx-assessment-slides/{index.html,nginx.conf}`가 있다. 기존 컨테이너가 사용한 Nginx 이미지 ID를 재사용한다.
- 웹 서버가 해당 도메인의 인증서를 갱신해 `/etc/sphinx-https/tls/`에 `fullchain.pem`, `privkey.pem`을 제공한다. 컨테이너의 UID와 GID 101이 파일을 읽을 수 있어야 한다. 이 디렉터리는 웹 루트와 분리해 읽기 전용으로 마운트한다.
- DNS 이름과 인증서가 일치하고 **기존 8080 허용 네트워크**에서 접속할 수 있어야 한다. 스크립트는 DNS, 보안 그룹, 80번과 443번 서비스에 손대지 않는다.

## 교체 순서

1. 편집을 마친 독립 실행형 HTML 한 파일의 SHA-256을 구한다. PowerShell에서는 `(Get-FileHash -Algorithm SHA256 -LiteralPath .\AI-Assessment.html).Hash.ToLower()`를 사용한다.
2. 기존 EC2에 SSH로 접속해 `mktemp -d /tmp/sphinx-deck.XXXXXXXXXX`로 임시 폴더를 만든다. 검토한 `publish.sh`, `nginx.conf.template`, `AI-Assessment.html` 세 파일만 그곳에 복사한다. 원본이 바뀌었다면 다시 복사하고 해시도 갱신한다.
3. 서버에서 세 파일이 있는 폴더로 이동하고 아래 명령을 실행한다. `SLIDE_HOST`는 포트가 없는 인증서의 DNS 이름, `SHA256`은 원본의 소문자 해시다.

```bash
bash -n publish.sh
sudo bash publish.sh "$SLIDE_HOST" AI-Assessment.html "$SHA256"
```

임시 컨테이너를 루프백에 띄워 인증서, 본문 해시, HTTP 이동과 설정 파일 접근 차단을 먼저 검사한다. 설정이 바뀌면 8080 전용 컨테이너를 교체하며 이때 잠깐 접속이 끊길 수 있다. 장표 내용만 바뀌면 같은 파일시스템에서 HTML을 원자적으로 교체한다. 교체 후 검증이 실패하면 직전 파일과 컨테이너를 복구한다.

## 확인과 복구

허용된 네트워크에서 다음 명령으로 확인한다. 인증서 검증은 켜 둔다.

```bash
curl -fsSL "http://$SLIDE_HOST:8080/" | sha256sum
curl -fsS "https://$SLIDE_HOST:8080/AI-Demo.html" | sha256sum
curl -fsS "https://$SLIDE_HOST/health.txt"
curl -fsS "https://$SLIDE_HOST/version.txt"
```

- 앞의 두 해시는 원본과 같아야 한다. `/`는 발표용이고 `/AI-Demo.html`은 동일한 문서가 경로를 읽어 연속 시연을 시작하는 주소다. 편집기 저장 API는 제공하지 않는다.
- HTTP 요청은 같은 경로의 HTTPS로 이동한다. TLS 연결마다 고정 디렉터리에서 인증서를 읽어 웹 서버의 인증서 교체를 반영한다. [Nginx SSL 모듈의 인증서 변수와 497 처리](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)를 사용한다.
- 웹의 상태 응답과 버전은 장표 교체 전과 같아야 한다. 확인 후에는 이번에 복사한 세 파일과 빈 임시 폴더를 정리한다.
- 직전 파일은 출력된 `/var/backups/sphinx-assessment-slides/` 하위 폴더에 보관한다. 이전 발표 내용만 복구하려면 그 안의 `index.html`과 해당 파일의 SHA-256으로 같은 스크립트를 다시 실행한다. 이 경우 HTTPS 설정을 유지한다.
