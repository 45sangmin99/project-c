# 사용자별 CLI 터미널

기본 설정에서는 미리 배정한 개인 환경을 최대 3명까지 연결합니다. [시험용 명단과 중계 서버 확장](relay.md#1000명-시험을-위한-확장-설계)은 별도 구성이며 실제 동시 접속 성능은 검증 전입니다. 일반 웹 배포로 중계 서버나 개인 작업이 자동 실행되지는 않습니다. 브라우저 데모와 실제 CLI 연결을 구분해 확인합니다.

| 연결 방식 | 웹 서버 | 개인 게이트웨이 |
| --- | --- | --- |
| 직접 연결 | 사용자마다 전용 HTTPS 원점을 지정합니다. `SPHINX_RELAY_ORIGIN`을 설정하지 않습니다. | `SPHINX_RELAY_AGENT_ORIGIN`을 설정하지 않습니다. 신뢰하는 TLS 프록시만 TCP 8787로 접근합니다. |
| [공용 중계 연결](relay.md) | `SPHINX_RELAY_ORIGIN`에 공개 ALB의 HTTPS 원점을 지정합니다. 사용자별 `origin` 필드는 제거합니다. | `SPHINX_RELAY_AGENT_ORIGIN`에 사설 WSS 원점을 지정합니다. 게이트웨이가 먼저 연결하며 8787은 열지 않습니다. |

두 방식 모두 [웹 계정 연결 설정](../../docs/desktop-identity.md#개인-작업-환경-연결)이 필요합니다. 사용하지 않는 변수는 빈 문자열을 넣지 말고 제거합니다. 아래 두 컨테이너는 사용자마다 따로 배정합니다. PID 공간을 분리하고 다른 사용자에게 볼륨이나 서명 키를 재할당하지 않습니다.

| 구성 | 역할 | 실행 UID:GID |
| --- | --- | --- |
| `gateway` | 티켓과 소유권을 검증하고 `/terminal`과 `/files`를 처리합니다. 중계 방식에서는 전용 임시 디렉터리의 Unix 소켓만 엽니다. | 10001:10000 |
| `runner` | 전용 Unix 소켓에서 요청을 받고 `node-pty`로 공식 CLI를 실행합니다. | 1000:10000 |

## 빌드와 운영 조건

운영자가 관리하는 Linux 빌더에서 이 폴더를 빌드 컨텍스트로 사용합니다. 기본 `runner`에는 CLI가 들어 있지 않습니다. 운영자가 검증한 Linux 실행 파일과 의존성을 `/opt/cli`에 읽기 전용으로 마운트합니다. 허가받은 경우에만 같은 구조의 사설 이미지를 `CLI_IMAGE`에 다이제스트로 지정해 `runner-pinned`를 빌드할 수 있습니다. 재현 가능한 빌드에는 두 Node 24 베이스 이미지도 다이제스트로 고정합니다.

```sh
docker build --target gateway --build-arg NODE_IMAGE="$NODE_IMAGE" --build-arg GATEWAY_IMAGE="$GATEWAY_IMAGE" -t sphinx-gateway .
docker build --target runner --build-arg NODE_IMAGE="$NODE_IMAGE" -t sphinx-runner .
# 사설 번들 사용 시 위 runner 빌드를 다음 명령으로 대체합니다.
docker build --target runner-pinned --build-arg NODE_IMAGE="$NODE_IMAGE" --build-arg CLI_IMAGE="$CLI_IMAGE" -t sphinx-runner .
```

각 사용자에게 다음 세 볼륨을 준비합니다. 중계 방식에서는 게이트웨이의 `/tmp`에 별도 쓰기 가능한 임시 공간도 제공합니다. `/workspace`와 홈은 서로 다른 파일시스템으로 유지합니다.

| 경로 | 소유자 | 권한 | 용도 |
| --- | --- | --- | --- |
| `/workspace` | 10001:10000 | 0750 | 두 컨테이너가 공유합니다. 게이트웨이가 시도별 UUID 디렉터리를 2770으로 생성합니다. |
| `/run/sphinx` | 1000:10000 | 0750 | 사용자별 전용 임시 소켓 볼륨입니다. 게이트웨이에서는 읽기 전용으로 마운트합니다. |
| `/home/node` | 1000:10000 | 0700 | 실행기 전용 암호화 볼륨입니다. 공식 CLI의 로그인 상태와 이력이 남을 수 있습니다. |

- 두 컨테이너에 `cap-drop=ALL`, `no-new-privileges`, 읽기 전용 루트, 별도 쓰기 가능한 임시 디렉터리, 메모리·CPU·PID 제한을 적용합니다. 호스트 소켓, 개인 파일, 클라우드 자격 증명, 메타데이터 및 관리망에 접근할 수 없도록 격리합니다. 실행기의 외부 통신은 승인된 서비스에 한정합니다.
- 실행기는 전용 PID 네임스페이스의 PID 1로 시작합니다. 별도 init을 앞에 두지 않습니다. 연결 종료 시 PTY 프로세스 그룹을 종료합니다. 분리된 프로세스가 남으면 실행기 자체가 종료되므로 운영자는 자동 재시작과 작업 전체의 수명 제한을 설정합니다.
- 두 개인 컨테이너 중 게이트웨이에만 `SPHINX_OWNER`(소문자 16진수 64자리), `SPHINX_DESKTOP_KEY`(작업별 무작위 32바이트 이상을 안전하게 인코딩한 문자열), `SPHINX_SITE`(경로나 끝 슬래시 없는 HTTPS 출처)를 전달합니다. 발급자, 공용 중계 사용 시 해당 중계, 개인 게이트웨이가 동일한 키 문자열을 UTF-8 그대로 사용합니다. 실행기에는 키를 전달하지 않습니다. 키는 빌드 인자와 로그에 넣지 않습니다.
- `SPHINX_PROVIDERS`는 허용할 CLI 이름을 쉼표로 구분합니다. 생략하면 세 명령 모두 허용합니다. 사용 권한, 원격 로그인 조건, 공급사 정책을 확인한 제품만 지정합니다. Linux에서 공식 CLI가 요구하는 인증 저장소를 사용할 수 있는지 먼저 확인합니다.
- TLS 프록시는 HTTPS와 WSS만 제공하고 `Origin` 및 WebSocket 업그레이드 헤더를 보존합니다. 인증 헤더, 요청 본문, 터미널 입출력의 기록·세션 녹화를 끕니다. `/files`는 신뢰하는 웹 백엔드가 호출합니다.

## 연결 규약

브라우저는 `/terminal`에 연결하고 5초 안에 `{ticket, cols, rows}`를 JSON 텍스트로 보냅니다. 티켓은 `base64url(JSON)`과 그 문자열에 대한 `base64url(HMAC-SHA256)`를 점으로 연결합니다. 필드는 `v=1`, `sub=SPHINX_OWNER`, `aud=terminal`, `provider`, `mode`, `jti`(일회용 UUID), `exp`(현재부터 최대 60초 이내인 정수 Unix 초), `problem`입니다. 사용한 UUID의 빈 디렉터리만 남겨 재사용을 차단합니다. 작업 볼륨을 교체할 때 서명 키도 교체합니다.

| 공급사 | login | logout | chat |
| --- | --- | --- | --- |
| [codex](https://developers.openai.com/codex/cli/reference/) | `codex login --device-auth` | `codex logout` | `codex` |
| [claude](https://code.claude.com/docs/en/cli-reference) | `claude auth login` | `claude auth logout` | `claude` |
| [antigravity](https://antigravity.google/docs/cli/reference/) | `agy login --no-browser` | `agy logout` | `agy` |

각 실행 파일은 `/opt/cli/bin`에 둡니다. 로그인과 로그아웃은 `problem=account`로 개인 홈에서 실행합니다. 채팅은 `problem`에 시도 UUID v4를 넣고 미리 준비한 `/workspace/<UUID>`에서 실행합니다. 이후 텍스트 메시지는 `{type:"input",data}`, `{type:"resize",cols,rows}`, `{type:"renew",ticket}`만 허용합니다. 서버는 PTY 출력만 문자열로 전송합니다. 크기는 1~512열, 1~256행이고 한 프레임은 최대 64 KiB입니다. 입력이 15분간 없거나 연결 후 2시간이 지나면 종료합니다. 동시 연결은 한 개이며 새 연결에는 새 티켓이 필요합니다.

브라우저는 연결 후 55초가 지나기 전에 로그인 상태를 다시 확인한 웹 백엔드에서 새 일회용 터미널 티켓을 받아 `renew`로 전송합니다. 갱신 때마다 다음 55초 동안 연결이 유지됩니다. 갱신 티켓의 사용자, 공급사, 실행 모드와 시도 ID가 처음과 같아야 합니다. 갱신 정보는 CLI에 전달하지 않으며 유휴 시간과 전체 사용 시간에는 영향을 주지 않습니다. 갱신이 없거나 검증에 실패하면 연결과 PTY를 종료합니다.

브리지는 공급사의 토큰을 추출하거나 보관하지 않습니다. 공식 CLI가 사용자 권한으로 실행하는 명령은 자기 홈과 작업 파일을 읽을 수 있습니다. 신뢰할 수 없는 코드가 개인 계정에 접근하는 위험을 사용자에게 안내합니다. 접속 종료와 로그아웃은 별개입니다. 사용자가 연결 해제를 요청하면 공식 로그아웃을 실행하고 보존 정책에 따라 전용 홈 볼륨도 폐기합니다.

제출은 `seed` → 터미널 사용 및 종료 → `read` → 제출 저장 성공 확인 → `finish` 순으로 처리합니다. 터미널이 열린 동안 모든 `/files` 요청은 HTTP 409를 반환합니다. 웹 백엔드는 연결이 닫힌 뒤 다시 요청합니다. 원본 채점 자료는 별도로 보존합니다. 그룹 쓰기가 가능한 디렉터리에서 읽기 전용 파일이 교체될 수 있습니다. CLI가 직접 생성한 제한 권한 파일로 수집·삭제가 실패하면 답안을 보존하고 운영자가 확인합니다.

## 검증

이 디렉터리에서 Node 24로 `npm ci --ignore-scripts`와 `npm test`를 실행합니다. 터미널 테스트는 가짜 PTY 및 임시 파일로 동작합니다. [중계 검증](relay.md#검증과-장애-대응)에는 별도 Redis를 사용하는 선택 검사도 있습니다. 실서버 투입 전에는 Linux에서 두 UID 간 파일 접근, Unix 소켓, 각 공급사의 로그인·로그아웃, 실제 PTY와 하위 프로세스 종료, 홈 격리 및 제출 복구를 별도로 확인합니다.
