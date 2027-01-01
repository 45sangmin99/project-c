# 응시 환경 전환과 검증

공용 dev는 서울 EKS 한 개에서 웹, API, 작업 처리기와 중계 서버를 유지한다. 앱 배포는 [dev 푸시 절차](dev-delivery/README.md)를 따른다. 응시 노드만 사용량에 맞춰 0대까지 줄인다. 로컬에서 `WORKSPACE_RUNTIME`을 생략하면 기존 ECS와 단일 Nest 프로세스를 쓴다. PR 검사에는 AWS 자격 증명이 없다.

공개 운영은 main 브랜치와 전용 S3 버킷을 쓴다. 기존 `sphinx-judge-dev` RDS 안에서 개발 `sphinx`와 운영 `sphinx_prod`의 DB·역할을 분리한다. 초기화와 서버 기동·중지는 [운영 서버 관리](production/README.md)를 따른다. 아래 두 DB를 함께 만드는 절차는 과거 전환 환경 전용이다. 공유 RDS에는 실행하지 않는다.

## 로컬 검사

Linux x86_64에서 Node 24, Docker Compose v2, Python 3.11 이상, OpenSSL, Terraform 1.13.5, Helm 3.19와 저장소 루트를 기준으로 한다. 로컬 Node가 참조하는 환경 변수에서 실계정 키와 접속 정보를 먼저 분리한다.

```bash
npm ci
python3 -m pip install -r infra/eks/tests/requirements.txt
for area in foundation runtime production dev-delivery; do
  terraform -chdir=infra/eks/$area init -input=false -backend=false -lockfile=readonly
  terraform -chdir=infra/eks/$area fmt -recursive -check
  terraform -chdir=infra/eks/$area validate
  terraform -chdir=infra/eks/$area test
done
helm lint infra/eks/chart -n dev -f infra/eks/tests/fixture.json
python3 -B -m unittest discover -s infra/eks/tests -p 'test_*.py'
bash infra/eks/tests/compat.sh
bash infra/eks/tests/system/check.sh
```

- `compat.sh`는 세 컨테이너의 코드를 한 호환성 검사 이미지에 모아 기본 런타임과 루트리스 runsc에서 같은 시나리오를 실행한다. 오프라인 라온 응답, CLI 대역, PTY, Unix 소켓, 파일, 변경 기록, 재연결, 프로세스 종료를 검사한다. 중첩된 runsc 검사에만 사용자 네임스페이스가 필요하다.
- `system/check.sh`는 매번 고유한 Compose 프로젝트를 만든다. 로컬 전용 DB와 역할, Redis, 버전이 있는 S3 호환 스토리지와 실제 API·Worker·중계 두 프로세스, Gateway·Runner·Sidecar를 연결한다. 브라우저의 HTTP·WS 클라이언트, 로그인 공개 키, ALB와 Kubernetes API는 검사 프로그램이 대신한다. 로그인용 OAuth와 모델을 호출하지 않는다. 준비 전 티켓 거절, 중계 교체, Redis 중단, 동일 작업 공간 복원, 동일 제출 키 재사용, 제출물 해시와 UID 조건부 삭제를 검증한다. 종료 시 해당 프로젝트와 볼륨만 회수한다.
- 로컬 DB 검사는 루트 `npm run db:up`과 `npm run db:migrate` 후 `npm run test:db`로 실행한다. 전용 로컬 저장소에만 `EKS_STORAGE_CHECK=local`을 지정해 API의 `versioning.spec.ts`를 별도로 실행한다. 계정이 다른 파일을 읽을 수 없는지, 10명과 5명 대기, 기한과 장애 복구도 확인한다.
- `tests/fixture.json`의 주소, 이미지, 자원과 호환성 플래그는 검사 전용이다. 실제 공급사 두 경로와 EKS에서의 격리 확인을 대신할 수 없다. 실제 CLI·라온 인증과 유료 호출, 운영 부하 검사는 별도 승인으로 분리한다.

## DB 적용 순서

1. 기존 dev는 현재 서비스의 마이그레이션 계정으로 `0023_problem_tags`까지 적용됐는지 확인한다. 백업과 복구 수단, 진행 중인 응시, 미정리 작업, 장기 트랜잭션을 먼저 점검한다. `0024_eks_workspaces`는 새 상태, 배정 정보와 입장 차단 표를 추가한다. 기존 행의 실행 방식은 `ecs`로 유지한다. 번호 열에 값을 채우고 제약을 검사하는 동안 테이블 잠금을 사용하므로 접근이 적은 시점에 짧은 잠금 제한을 둔다. 앱 배포 전에 검토한 마이그레이션을 [기존 이관 절차](../../deploy/README.md)로 한 번 적용한다. 앱 롤백 시 이력을 지우지 않는다.
2. 전환용 PostgreSQL의 **새로운 두 데이터베이스**를 준비할 때에만 관리자 계정으로 `psql -X -d postgres -f infra/eks/sql/initialize.sql`을 실행한다. 같은 이름이 이미 있으면 중단한다. 기존 공유 DB나 그 역할을 이 스크립트로 수정하지 않는다. 비밀번호는 승인된 별도 비밀 저장소에서 발급한다.
3. 각각의 `sphinx_{dev,prod}_migrate`로 해당 DB의 `DATABASE_URL`과 `API_DB_ROLE=sphinx_{dev,prod}_api`를 지정하고 `node packages/database/dist/migrate.js`를 실행한다. 같은 계정의 psql로 `sql/grants.sql`, 개발 전용 `sql/operations.sql` 또는 운영 전용 `sql/published.sql`, `sql/verify.sql`을 순서대로 실행한다. 반대 환경 접속이 거절되는지도 실제 역할별로 확인한다.
4. 공개 승인된 자료만 운영 공개 뷰를 거쳐 복제 대상으로 삼는다. 개발 앱에 운영 DB 자격 증명을 주지 않는다. 문제 초기 파일은 별도 공개 승인 버킷에서 `practice-materials/<문제 ID>/shared/` 아래만 읽을 수 있다. 제출물, 원문 로그, 회원, 비공개 문제를 복제하지 않는다. 복제 주기와 수단, 실제 데이터 이관은 별도 결정한다.

## 기존 개발 환경을 이관하는 경우

- 기존 개발 DB 이름이 `sphinx`일 때만 관리 실행기에 `PGDATABASE=sphinx`와 `SPHINX_EXISTING_DEV_HOST`를 지정한다. 승인된 개발 RDS 주소가 `PGHOST`와 정확히 일치해야 한다. 기본 구성은 `sphinx_dev`를 유지한다. DB 사용자와 인증서 검증 규칙은 같다.
- 개발 API의 `S3_BUCKET`과 `WORKSPACE_PRIVATE_BUCKET`은 동일한 버전 관리 저장소를 사용한다. 이전 ECS 응시도 소유자와 제출 경로를 검사한 뒤 같은 저장소에서 읽는다. [이관·권한·감독 자료 만료와 복구 절차](storage.md)를 따른다.
- 사전에 만든 응시 노드용 인스턴스 프로파일이 있으면 `pool.instanceProfile`을 사용한다. [gVisor 볼륨 공유 설정](https://gvisor.dev/docs/user_guide/containerd/configuration/)이 노드와 Job 양쪽에 필요하다. 통신 소켓 두 개와 작업 폴더는 같은 응시 안에서만 공유하고 수집기 저널은 해당 컨테이너만 사용한다. 노드 설정을 바꾸면 진행 중인 응시가 끝나고 새 노드가 뜬 뒤 실제 파일 복원과 터미널 재접속까지 확인한다.

## 배포 전 준비

- **영구 기반**은 `foundation`이다. 버전 관리와 암호화를 켠 상태 버킷, 전용 역할, VPC와 두 AZ의 public·worker·data 서브넷, 인터넷 게이트웨이, 워커 경로에 연결된 S3 Gateway Endpoint, 보호된 Single-AZ RDS, 비공개 버킷과 ECR을 확인한다. 기존 자원은 소유자와 주소를 대조한 뒤 검토된 import 계획으로만 편입한다. 기존 RDS의 자격 증명과 수명주기 차이, 교체 계획을 먼저 검토한다. 이번 전환 코드 배포로 기존 자원을 자동 편입하거나 해제하지 않는다.
- **실행 자원**은 `runtime`이다. 전용 상태 버킷 및 잠금 객체는 영구 기반과 분리한다. 개발 상태 키는 `sphinx/runtime/dev/terraform.tfstate`다. 운영에는 별도 계정 또는 역할과 버킷, 별도의 명시적인 backend key를 쓴다. 기존 개발용 수동 실행기와 운영용 `prod.ps1`은 분리한다. IAM 쓰기와 foundation 삭제 권한을 주지 않는다. 기존 환경의 버킷·DB·이미지는 회수 대상에서 제외한다.
- **네트워크**는 서울 2a·2c를 사용한다. ALB에는 ACM 인증서와 검토한 원본 주소만 허용한다. 호스트용 DNS 설정과 전용 관리망에서 private EKS API·RDS에 접근하는 경로를 확인한다. 워커의 공인 IP를 끈다. 개발의 임시 NAT 1개, 운영의 AZ별 NAT, 워커 경로와 EIP는 실행 영역으로 묶는다. 클러스터에 엄격한 VPC CNI 정책을 적용하고 시스템 네임스페이스 통신을 먼저 허용한 뒤 서비스를 기동한다.
- **클러스터 수동 관리용 워크플로**는 별도 등록 시에만 사용한다. 현재 dev의 푸시 배포와 독립적이며 기본 브랜치와 운영 환경을 변경하지 않는다. 이 수동 기능을 활성화하려면 기본 브랜치 등록과 GitHub 보호 환경 승인이 필요하다. `eks-dev.yml`과 `eks-images.yml`은 기본 브랜치의 검토된 코드만 실행한다. 공개 PR 코드를 관리망의 전용 Linux 실행기로 보내지 않는다. 보호 환경은 `eks-dev-read`, `eks-dev`, `eks-dev-images`다. OIDC 신뢰를 저장소와 환경으로, 환경 배포를 신뢰한 브랜치로 한정한다. 읽기 전용 상태 확인 역할과 변경 역할은 분리한다. 운영 역할을 여기에 연결하지 않는다.
- **도구와 인증서**는 `sphinx-eks-ops` 실행기에 AWS CLI v2, kubectl, Helm, Terraform, psql, Node, Python, OpenSSL, 서울 RDS CA `/etc/ssl/rds.pem`이 필요하다. 자동 복구용 CodeBuild 이미지는 `ops/Dockerfile.cleanup`을 검토한 도구 이미지 위에서 빌드한다. 필요한 권한은 [역할별 범위](permissions.md)를 참조한다.

## 설정과 릴리스

워크플로의 `vars`는 일반 설정 전용이고 비밀값은 `secrets` 또는 AWS Secrets Manager에만 둔다. 상태 파일, 계획 파일, kubeconfig, 서명 키, 세션 쿠키를 저장소나 아티팩트에 넣지 않는다.

| 설정 | 준비할 값 |
| --- | --- |
| `EKS_RUNTIME_INPUTS` | `runtime/variables.tf`와 `load-balancer.tf`의 network, 역할, 관리망, 버전, 한도, ingress. 계정·환경·실행 ID와 초기화 순서는 실행기가 주입한다. |
| `EKS_VALUES` | Helm 값. 개발 복제 수 각 1, 비공개 ECR digest, 풀의 AMI·자원 총량·on-demand·runsc 버전과 SHA-512, 요청량 및 상한을 검토한다. 호환성 검증이 끝난 뒤에만 `pool.compatibilityVerified`를 켠다. 초기 파일 읽기 전용 공유는 `sharedMaterialsBucket`으로 선택한다. |
| `EKS_CONTROLLERS` | karpenter-crd, karpenter, cluster-autoscaler, aws-load-balancer-controller, metrics-server 차트 버전과 autoscalerImage를 고정한다. |
| 역할별 비밀 | `/sphinx/dev/eks/{web,api,relay,worker}-env`의 JSON에 역할별 DATABASE_URL을 넣는다. DB 호스트와 역할, verify-full, sslrootcert 경로를 검사한다. 웹 인증 설정은 web, 라온 키는 api, WORKSPACE_SIGNING_KEY는 api·worker·relay에 둔다. `/sphinx/dev/eks/collector`에는 ca.crt, tls.crt, tls.key를 넣는다. collector.dev.svc의 SAN과 신뢰 체인, 키 일치를 검사한다. |
| `EKS_CHECK` | origin, problemId, problemVersionId와 rates. 서울 지역, USD, effectiveOn 일자, instances별 시간 단가, cluster·nat·cache·alb·publicIpv4 시간 단가를 직접 확인한다. 추정치에는 트래픽·스토리지·과금 단위 등이 빠질 수 있어 실제 청구서를 대체하지 않는다. |

1. `eks-images.yml`은 services 또는 attempts 이미지를 각각 빌드하고 비공개 ECR digest를 남긴다. 일반 runner는 라온 전용이다. personal을 켜면 승인받은 CLI 바이너리와 SHA-256을 별도로 검사한다. `choice`와 `antigravity`에는 personal 또는 multi-cli 이미지가 필요하다. 사용자의 로그인 파일을 이미지에 넣지 않는다.
2. `eks-dev.yml`에서 status로 공유 클러스터를 먼저 확인한다. 승인된 start만 사용하고 기존 환경이 있으면 재사용한다. 일부만 생성된 상태, 미확인 자원, 잘못된 계정에서 자동 생성과 삭제를 중단한다. 새 ALB의 주소에 맞춰 승인된 DNS를 연결한 뒤 HTTPS·API·WS를 확인한다.
3. release-services는 API, Worker, 중계, 웹의 준비 상태를 순차 확인한다. 실패하면 변경한 Deployment를 역순으로 되돌린다. release-attempts는 새 작업의 이미지 명세만 교체한다. 이전 버전이 저장한 배정과 이미지 digest를 유지한다. relay는 개발 중계만 1대 또는 2대로 조절한다.
4. 유료 테스트는 건마다 생성과 종료를 함께 승인받는다. test는 필수 기록 동의만 마친 전용 세션 1개, load는 서로 다른 16개를 보호 환경의 JSON 배열로 받는다. 16번째는 정원 초과 거절 확인용이다. 세션을 직접 발급하거나 개인 AI 로그인을 대신하지 않는다. 운영 100명 부하를 이 동작으로 실행하지 않는다.
5. 독립 검사가 필요할 때만 임시 네임스페이스를 쓴다. 실행 ID와 UID, 다른 사용자·작업, 제출물과 기록 저장을 확인한다. 성공·실패·취소 후 해당 실행이 만든 임시 자원만 회수한다. 등록한 지 1시간이 되면 외부 예약이 재확인한다. 하루 한 번 대조하는 외부 복구 작업도 같은 안전 조건을 적용한다. 예약·작업 실행·검증이 불확실하면 삭제를 보류하고 남은 ID를 확인한다.
6. 공용 개발 환경을 내릴 때는 모든 사용이 끝난 뒤 별도의 stop을 실행한다. 신규 입장과 중복 회수를 차단하고, 실행 기록·미완료 응시·이전 실행·저장 누락을 검사한다. 대상 그룹 연결을 해제하고 Terraform이 확인한 개발 실행 계획만 적용한다. 클러스터·워커·ALB·Redis·NAT·경로·EIP와 상태 파일, 영구 자원 보존을 대조한다. 일부만 삭제됐으면 재생성하거나 임의로 상태를 지우지 않고 잔여 목록을 먼저 확인한다.

## 모니터링

공용 dev의 웹과 API를 이전한 후 기존 PlayGround를 2GiB로 증설했다. 기존 20GiB 루트 디스크를 유지한다. HTTPS와 발표장표, 문제 생성 작업도 이 서버를 쓰므로 모니터링 컨테이너마다 메모리 한도를 둔다. 이 서버의 고정 IP는 개발 클러스터의 임시 NAT 주소와 별도로 관리한다.

1. dev의 전용 관측 역할은 기존 서버에서만 맡을 수 있다. IAM은 개발 클러스터 정보와 선택한 AWS 예산을 읽을 수 있게 한다. `monitor.use_delivery_path`는 [배포용 사설 경로](dev-delivery/README.md)가 같은 서버의 사설 주소 하나로 이미 열려 있을 때만 켠다. Helm에서 `monitoring.enabled`를 켜고 관측 그룹이 서비스 상태, 노드·메모리 지표, 응시 작업 및 이벤트만 조회할 수 있는지 확인한다.
2. 서버의 `/opt/sphinx-observe`에 [구성 파일](monitoring)을 둔다. `/etc/sphinx-observe/monitor.env`에서 AWS_ACCOUNT_ID, AWS_CONFIG_FILE, AWS_PROFILE, SPHINX_ORIGIN, BUDGET_NAME, EXPECT_DEV를 지정한다. AWS 프로필은 인스턴스 역할에서 전용 관측 역할로 전환한다. 수집기 전용 hosts 파일로 기존 도메인을 루프백에 연결해 인증서를 검증하면서 로컬 Nginx와 ALB를 통해 사이트 상태를 검사한다. 외부 DNS와 인터넷 연결은 별도로 검사한다.
3. `sphinx-observe.service`는 127.0.0.1:9477에서 집계값만 제공한다. 계획 정지 시 EXPECT_DEV를 false로 바꾸고 수집기를 재시작한다. Grafana의 초기 비밀번호는 서버에서 생성해 `/etc/sphinx-observe/dashboard`로만 주입한다. 로그인 정보와 웹훅은 Git, 배포 로그와 채팅에 남기지 않는다.
4. 이 서버에서 `docker compose up -d`로 Prometheus 9090, Alertmanager 9093, Grafana 3030을 루프백에만 연다. 기본 경보는 서버 안에서 확인한다. 승인한 Discord 웹훅이 준비되면 `/etc/sphinx-observe/discord` 파일을 Alertmanager 사용자만 읽게 하고 `docker compose -f compose.yaml -f compose.discord.yaml up -d alerts`로 외부 전송을 따로 켠다. 비용 경보는 기존 예산 기간의 누적 지출과 한도를 비교한다. 경보가 발생해도 서버를 자동으로 중지하지 않는다.
5. AWS CLI와 [Session Manager 플러그인](https://docs.aws.amazon.com/systems-manager/latest/userguide/install-plugin-windows.html)이 있는 관리 PC에서 아래 명령으로 연결한 뒤 [Grafana](http://127.0.0.1:3030/d/sphinx-dev)를 연다. 서버 ID는 기존 HTTPS 입구에 해당하는 값을 사용한다. 인스턴스 ID와 접속 권한은 관리자가 확인한다.

```powershell
$instanceId = Read-Host "개발 HTTPS 서버 인스턴스 ID"
aws ssm start-session --region ap-northeast-2 --target $instanceId --document-name AWS-StartPortForwardingSession --parameters portNumber=3030,localPortNumber=3030
```

Prometheus 데이터는 최대 30일과 5GB 중 먼저 도달한 한도에 맞춰 정리한다. 24시간이 지난 뒤 대시보드의 블록 순증가량과 루트 볼륨 여유를 함께 확인한다. 클러스터를 회수할 때 모니터링 볼륨은 보존한다. 기존 서버를 삭제하면 이 루트 볼륨도 사라질 수 있다.

### 개인 CLI가 있는 응시 이미지

| 이미지 대상 | 지원하는 AI | 비고 |
| --- | --- | --- |
| `runner` 또는 `default-runner` | RAON | 서버의 기존 라온 연동 사용 |
| `personal` | RAON, Antigravity | 기존 Antigravity 설치 파일과 체크섬 필요 |
| `multi-cli` | RAON, Antigravity, Codex, Claude Code | Linux x86-64 전용, 공급사 제공 조건과 인증 방식 확인 후 별도 선택 |
| `pi-runner` | Pi (`choice`이면 RAON도 함께) | API의 AI 게이트웨이 설정 필요, 아래 시범 절차로 확인 |

- `attempt.provider=choice`일 때 실행기가 지원하는 목록을 브라우저로 보낸다. 고정 설정은 `raon`, `antigravity`, `codex`, `claude`, `pi` 중 하나로 지정하며 재개 시 저장된 도구와 모델을 유지한다. 프로필을 바꾸기 전에 기존 응시가 사용하던 이미지와 설정을 보존한다.
- 새 대상은 `group=attempts`, `personal=true`, `native_cli=true`로 명시한 경우에만 빌드한다. `ops/images.sh`가 공식 npm Linux 배포 아카이브를 가져오고 `Dockerfile.workspace`가 고정 SHA-256을 검사한다. 버전을 올릴 때 두 파일의 버전, 설치 경로, 해시와 실제 로그인 명령을 함께 확인한다. 새 이미지를 적용할 때는 호환되는 API·웹·중계·Worker와 Runner·Sidecar를 함께 준비해야 한다. 예전 실행기는 기존 두 가지 선택지만 노출한다.
- 두 CLI는 가운데 창에서 직접 실행한다. 시작 모델은 [Codex](https://developers.openai.com/codex/models)의 `gpt-6.2-sol`과 [Claude Code](https://code.claude.com/docs/en/model-config)의 `claude-sonnet-5-6`이다. Codex는 UserPromptSubmit에서 다른 모델의 요청을 차단하고 Claude Code는 관리 설정의 허용 모델을 고정한다. 계정의 사용 권한을 미리 확인한다. 사용자 로그인과 실제 호출은 별도 검증이 필요하다.
- 인증과 작업용 의사 터미널의 입출력은 브라우저로만 보낸다. 명령 이력이나 저장된 대화에서 재생하지 않는다. `attempt-evidence-v3` 고지에 동의한 새 응시는 [Codex 훅](https://developers.openai.com/codex/hooks)과 [Claude Code 훅](https://code.claude.com/docs/en/hooks)에서 제공하는 질문, 최종 답변, 도구 입력과 결과 본문을 필터링한 뒤 기록한다. Antigravity는 ACP 문답에 도구 훅 결과를 연결한다. 이전 고지로 시작한 응시는 기존의 수집 범위를 유지한다. [항목과 제외 기준](../desktop-agent/WORKSPACE.md)을 참고한다. 인증 디렉터리는 작업 폴더 밖에 두고 백업과 제출에서 제외한다. 작업 파일에 직접 비밀값을 쓰면 노출될 수 있다. 인증 정보는 작업 파일이나 Bash에 입력하지 않는다.
- 이 설정은 호스팅 승인을 의미하지 않는다. 서비스 제공 전에 [OpenAI 인증 안내](https://developers.openai.com/siwc)와 [Anthropic의 호스팅 및 인증 조건](https://code.claude.com/docs/en/legal-and-compliance)을 확인한다. CLI 자체의 인증을 사용하며 서비스가 구독 토큰을 받아 모델 호출을 대행하지 않는다.
- 로컬 `tests/compat.sh`는 외부 공급사에 로그인하지 않는다. 네 도구의 대역으로 실제 Gateway, Runner, Sidecar 사이의 입출력, 작업 중 제출, 저장, 재접속과 종료를 검증한다.

### Pi를 일부 계정에만 먼저 켜기

`pilot`에 적은 계정의 **새 응시**만 Pi 이미지로 만든다. 다른 계정은 `attempt`의 이미지와 AI를 그대로 쓴다. 이미 시작한 응시는 저장된 설정으로 끝까지 진행하므로 도중에 켜거나 꺼도 바뀌지 않는다.

1. 이 코드가 들어간 웹, API, Worker, 중계를 먼저 배포한다. `pilot`이 비어 있으면 동작이 달라지지 않는다.
2. `ops/images.sh`를 `GROUP=attempts`, `PI=true`로 실행한다. `eks-images.yml`은 기본 브랜치에 등록한 뒤에만 쓸 수 있다. `gateway`, `sidecar`, `runner`와 별도로 `pi-runner` 이미지가 생긴다. Sidecar도 이번 빌드를 써야 한다. 모델 요청을 넘기는 기능이 Sidecar에 있다.
3. API의 비밀에만 `AI_GATEWAY_URL`(HTTPS, `/v1`까지)과 `AI_GATEWAY_KEY`를 넣는다. 응시 컨테이너에는 키를 넣지 않는다. 게이트웨이를 만들기 전에는 이 둘을 비워 두고 `raonOptOutConfirmed=true`와 기존 `RAON_API_KEY`로 라온을 쓴다. 이때 모델은 `raon-1-mini`, 형식은 `openai-completions`다.
4. 배포 값에 `pilot`을 넣고 `release-attempts`를 실행한다.

   ```json
   {
     "users": ["계정 UUID"],
     "provider": "pi",
     "runner": { "image": "…@sha256:…", "requests": {}, "limits": {} },
     "sidecar": { "image": "…@sha256:…", "requests": {}, "limits": {} },
     "gateway": { "image": "…@sha256:…", "requests": {}, "limits": {} },
     "pi": { "api": "openai-completions", "models": [{ "id": "모델 이름" }], "approval": "ask" }
   }
   ```

   `api`는 게이트웨이가 받는 형식에 맞춰 `openai-completions`, `openai-responses`, `anthropic-messages` 중에서 고른다. `approval`이 `ask`이면 파일 수정과 명령 실행 전에 응시자에게 묻는다.
5. 해당 계정으로 새 응시를 만들어 확인한다. 문제가 있으면 `pilot`을 비우고 `release-attempts`를 다시 실행한다.
6. 확인이 끝나면 `pilot`의 `provider`, `runner`, `pi`를 `attempt`로 옮기고 `pilot`을 비운다.

`tests/runner-image.sh`는 실제 Pi와 가짜 게이트웨이로 Gateway, Runner, Sidecar 사이의 입출력과 기록을 확인한다. 외부로 요청을 보내지 않는다.
