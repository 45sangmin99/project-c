# Sphinx 운영 서버 관리

저장소 루트의 PowerShell에서 실행한다. 리전은 서울이다. 한 번 준비한 운영 DB와 파일은 서버를 껐다 켜도 유지한다. GitHub Actions에서 서버 전원을 켜는 권한은 주지 않는다.

## 평소 사용하는 명령

| 원하는 작업 | 명령 | 확인할 결과 |
|---|---|---|
| 과금 대상과 배포 상태 조회 | `.\infra\eks\prod.ps1 status` | 마지막 작업, 관리 자원 수, DB 상태와 자동 시작 시각, EKS, ALB, main 배포 가능 여부 |
| 최신 main으로 켜기 | `.\infra\eks\prod.ps1 start` | `ready`와 배포한 전체 커밋 ID |
| 실행 중인 서비스 검사 | `.\infra\eks\prod.ps1 check` | 최신 main과 버전 일치, HTTPS, 4종 서비스 복제본, 자동 확장 지표, 익명 세션 상태 |
| 서버와 DB 중지 | `.\infra\eks\prod.ps1 stop` | `off`, 실행 자원 0개, DB `stopped` |
| DB를 계속 켜 두고 서버 중지 | `.\infra\eks\prod.ps1 stop -KeepDbRunning` | 실행 자원 0개, DB `available` |

- `No managed base`가 보이면 운영 기반을 아직 만들지 않은 상태다. 최초 설치 절차를 먼저 진행한다.
- `start`는 서버를 새로 만드는 작업이라 수십 분이 걸릴 수 있다. 전원이 켜져 있는 상태의 일반 앱 업데이트는 main 배포 워크플로가 담당한다. `start`를 다시 실행하면 기존 서비스 상태를 확인한다.
- `stop`은 신규 응시를 막은 뒤 실행 중인 응시, 남은 작업, 제출물 저장 상태와 S3 무결성을 확인한다. 검사에 실패하면 중지 절차를 멈춘다. 서비스 중이던 환경은 입장 차단을 해제한 뒤 원인을 확인한다. 강제로 DB 행이나 S3 파일을 지우지 않는다.
- 중지 시 EKS, 관리 서버와 서비스 노드, 응시 노드, Redis, ALB, NAT, 임시 공인 IP, 실행용 네트워크 규칙을 회수한다. 자동 관리한 Route 53 레코드도 회수한다. 외부 DNS를 쓰면 사용자가 관리하는 레코드를 별도로 해제하고 재시작 시 바뀐 ALB 주소로 갱신한다.
- DB와 백업, 버전 관리된 제출물, 이미지, 상태 버킷, VPC, IAM 역할과 시크릿은 유지한다. [RDS 일시 정지](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_StopInstance.html)는 최장 7일이다. AWS가 DB를 자동 재시작하면 인스턴스 요금이 다시 붙는다. 운영 앱이 같이 켜지지는 않는다. `status`에서 재시작 시각을 확인한다.

## 최초 준비

1. AWS CLI v2와 [Session Manager 플러그인](https://docs.aws.amazon.com/systems-manager/latest/userguide/install-plugin-windows.html), Git, Terraform 1.13.5, Python 3.12, Node 24, PostgreSQL 17의 psql을 준비한다. `python -m pip install -r infra/eks/production/requirements.txt`를 실행한다. 배포 작업은 장기 액세스 키를 저장하지 않는 별도 운영 역할로 실행한다. 루트 계정을 상시 운영에 사용하지 않는다.
2. 기본 프로필은 `project-c`다. `-Profile`로 다른 프로필을 고를 수 있다. `-Account` 또는 `AWS_ACCOUNT_ID`에 작업 대상 계정 번호를 명시한다. 이 PC에만 있는 `production/operator.local.json`에서 `account`, `python`, `tools` 경로를 지정할 수도 있다. 설정과 인증정보를 Git에 넣지 않는다. `tools` 경로 아래 `ssm/bin`이 있으면 해당 플러그인을 명령 실행 중에만 사용한다.
3. 서울 리전에서 NAT 2개에 사용할 **여유 EIP 2개**와 서비스·응시 노드용 EC2 할당량을 확보한다. 현재 할당량이 5개이고 다른 환경이 4개를 쓴다면 최소 6개가 필요하다. 남의 IP를 회수하지 않는다. `10.92.0.0/16`과 기존 관리망의 주소가 겹치지 않는지 확인한다.
4. `.\infra\eks\prod.ps1 prepare`는 최초 한 번 실행한다. 별도 VPC, PostgreSQL 17 Multi-AZ, 저장소, 운영 역할과 ECR을 생성한 뒤 DB를 일시 정지한다. **비용이 시작된다.** 출력된 운영 역할 ARN을 GitHub 저장소 변수 `PROJECT_C_PROD_ROLE_ARN`에 넣는다. AWS OIDC 신뢰 대상과 저장소의 실제 main 브랜치 주체가 일치해야 한다.
5. `settings.example.json`을 같은 폴더의 `settings.local.json`으로 복사한다. 제어 가능한 운영용 호스트 이름과 그 이름이 SAN에 직접 포함된 서울 ACM 발급 완료 인증서 ARN을 적는다. dev 주소나 리허설 인증서를 재사용하지 않는다. 이미 보유한 도메인의 별도 서브도메인도 사용할 수 있다.
6. `ingress.trusted_cidrs`는 접근을 허용할 IPv4 대역이다. 공개가 승인된 때에만 전체 공개한다. 제한 공개 중에는 GitHub 배포 검사 요청도 허용된 출발지에서 보내야 한다. 전용 Route 53 호스팅 영역을 자동 관리하려면 `dns_zone_id`를 지정한다. 기존 레코드를 덮어쓰지 않는다. `null`이면 DNS 공급자에서 매번 CNAME을 지정한다.
7. 운영 설정의 `monitor`는 관리망 경로와 전용 관측 역할이 준비된 후 연결한다. 앱 인증정보, DB 비밀번호, OAuth 비밀키와 모델 키는 로컬 설정 파일이나 Terraform 변수에 기록하지 않는다.

## 처음 한 번 DB 설치

운영 코드를 검토한 커밋에서 `npm ci`와 `npm run build -w @project-c/database`를 먼저 실행한다. DB 관리자 계정은 운영자만 사용한다. GitHub 배포 역할과 관리용 EC2에는 운영 DB 관리자 암호를 읽는 권한을 주지 않는다.

이 PC에 준비된 도구를 쓸 때 두 번째 창에서 다음을 실행하면 psql을 해당 창에서 사용할 수 있다. 다른 PC에서 psql이 이미 PATH에 있으면 생략한다.

```powershell
$tools = (Get-Content -Raw .\infra\eks\production\operator.local.json | ConvertFrom-Json).tools
$env:PATH = "$tools/pgsql/bin;$env:PATH"
psql --version
```

첫 PowerShell 창에서 `.\infra\eks\prod.ps1 setup-db`를 실행한다. 이 단계에서 유료 실행 자원과 DB가 켜진다. 앱과 DNS 게시 전 단계에서 SSM이 로컬 포트 15432를 운영 RDS로 전달한다. AWS 자격 증명을 주기적으로 갱신할 수 있는 프로필을 사용한다.

두 번째 PowerShell 창에서 아래 값을 설정한다. `PGHOST`는 첫 창의 `Database TLS host` 값이다. `PGHOSTADDR`은 터널로 연결하기 위한 주소다. [서울 RDS 인증서 묶음](https://truststore.pki.rds.amazonaws.com/ap-northeast-2/ap-northeast-2-bundle.pem)을 신뢰하는 로컬 파일로 준비한다.

```powershell
$env:PGHOST = '<출력된 운영 RDS 호스트>'
$env:PGHOSTADDR = '127.0.0.1'
$env:PGPORT = '15432'
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = '<서울 RDS 인증서 묶음 절대 경로>'
psql -X -W -U sphinx_owner -d postgres -f infra/eks/sql/initialize-prod.sql
```

이 설치 스크립트는 빈 운영 전용 RDS에서만 실행한다. RDS가 Secrets Manager에서 관리하는 관리자 암호를 사용한다. psql의 암호 입력 창에서 마이그레이션과 각 역할에 서로 다른 암호를 지정하고 승인된 비밀 저장소에 보관한다. 이미 사용하는 운영 DB에서는 초기화를 재실행하지 않는다.

다음 단계부터는 `sphinx_prod_migrate`만 사용한다. PowerShell 7에서 다음을 실행한다. 이후 스키마 변경도 백업과 이전 버전의 호환성을 확인한 뒤 별도로 실행한다. 저장소의 일반 `verify.sql`은 두 DB가 한 인스턴스에 있을 때 사용하는 검사이므로 전용 RDS에서는 `verify-prod.sql`을 쓴다.

```powershell
try {
    $env:PGPASSWORD = Read-Host -MaskInput 'sphinx_prod_migrate 암호'
    node infra/eks/ops/prod-migrate.mjs
    if ($LASTEXITCODE) { throw '마이그레이션 실패' }
    foreach ($file in 'grants.sql','prod-operations.sql','published.sql','verify-prod.sql') {
        psql -X -w -v ON_ERROR_STOP=1 -U sphinx_prod_migrate -d sphinx_prod -f "infra/eks/sql/$file"
        if ($LASTEXITCODE) { throw "$file 실패" }
    }
}
finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
```

두 번째 창을 닫고 첫 창의 터널을 종료한다. `status`에서 `database` 단계를 확인한다. 준비가 길어지면 `stop`으로 유료 서버와 DB를 멈춘다. DB 작업이 끝날 때까지 같은 운영 환경의 시작, 종료와 배포 작업은 순서를 기다리거나 잠금 오류로 종료된다.

## 앱 인증정보와 이미지

AWS Secrets Manager 서울 리전에 JSON 문자열 필드로 구성된 다음 비밀을 등록한다. 운영자의 시작 명령은 현재 버전의 존재만 먼저 확인한다. 관리 호스트가 앱을 배포할 때 실제 값을 검사한다.

| `/sphinx/prod/eks/` 아래 이름 | 필수 값 |
|---|---|
| `web-env` | 웹 전용 `DATABASE_URL`, 문자열 `AUTH_ENABLED=true`, `AUTH_JWT_PRIVATE_KEY` 비공개 JWK 문자열과 GitHub 또는 Google OAuth의 `AUTH_<공급자>_ID`, `AUTH_<공급자>_SECRET` |
| `api-env` | API 전용 `DATABASE_URL`, `WORKSPACE_SIGNING_KEY`, `RAON_API_KEY` |
| `worker-env`, `relay-env` | 각각 다른 역할의 `DATABASE_URL`과 API와 동일한 `WORKSPACE_SIGNING_KEY` |
| `ops` | `sphinx_prod_ops` 역할의 `PGPASSWORD` |
| `collector` | `collector.prod.svc`가 SAN에 포함된 `tls.crt`, 대응하는 `tls.key`, 검증용 `ca.crt` |

- DB URL의 형식은 `postgresql://sphinx_prod_<역할>:<URL 인코딩한 암호>@<운영 RDS 호스트>:5432/sphinx_prod?sslmode=verify-full&sslrootcert=/etc/ssl/rds.pem`이다. 개발용 로그인, 테스트 데이터, 데모, 로컬 DB, 별도 AWS 키 설정은 제외한다. 워크스페이스 서명 키는 EC P-256 비공개 PEM을 쓴다.
- [앱 워크플로](../../../.github/workflows/dev-site.yml)가 main에서 검증한 `api-prod-<전체 SHA>`와 `web-prod-<전체 SHA>`를 불변 운영 ECR `sphinx/prod-eks`에 게시해야 한다. 기존 main이 이 변경을 포함하지 않으면 먼저 정상적인 PR 절차로 반영한다.
- [응시 이미지 워크플로](../../../.github/workflows/eks-images.yml)를 main에서 `production_attempts=true`와 `group=attempts`로 실행한다. 개인용 CLI와 Pi 옵션은 끈다. `settings.local.json`에 실제 검증한 `gateway`, `runner`, `sidecar`의 `sha256:…` 값과 호환되는 EKS AL2023 x86_64 AMI ID를 지정한다.
- 실제 응시 도구와 gVisor 호환성을 검증한 뒤 `compatibilityVerified`를 켠다. 라온 측 데이터 사용 설정을 확인한 후에만 `raonOptOutConfirmed`를 켠다. 감독 기능 `proctoring`은 동의·보관·삭제 검증 전까지 꺼 둔다. 기능 승인과 변경 이력을 따로 남긴다.

## 배포 동작과 장애 대응

- dev와 main은 같은 검증·빌드·Helm 템플릿·롤아웃 코드를 쓴다. 계정 내 데이터, 이미지, 배포 역할, 클러스터, 상태와 설정은 환경별로 분리한다. dev는 `sphinx-dev`, main은 `sphinx-prod`만 대상으로 한다.
- `start`는 EKS API를 비공개로 만들고 SSM 관리 호스트로 작업한다. 네트워크 격리와 DNS를 검사한 뒤 앱을 배포한다. 서비스 4종은 각각 최소 2개로 두 AZ에 분산한다. 운영 워커와 응시자 노드는 별도다. 웹·API·릴레이의 종료 전 대기 시간은 15초다.
- 운영 호스트 이름으로 인증서를 검증하며 ALB에 직접 HTTPS 검사를 보낸다. 앱 상태, 버전, 로그인 차단을 확인하고 최신 main과 다시 대조한 다음 DNS와 배포 경로를 활성화한다. 외부 DNS라면 이 단계에서 출력된 ALB 주소를 연결하고 실제 외부 URL도 검사한다.
- 운영용 `PROJECT_C_PROD_ROLE_ARN`이 비어 있으면 main 푸시에서도 앱을 검증하고 검증한 이미지를 하루 동안 GitHub에 보관한다. 이때 AWS 배포는 건너뛰고 작업 요약에 경고를 남긴다. 역할을 등록한 뒤 main에서 **Verify and deploy Sphinx** 워크플로를 수동 실행한다. 수동 실행에서 역할이 누락됐거나 등록된 역할 형식이 잘못됐으면 배포 작업은 실패한다.
- 실행 중 main 푸시는 같은 S3 잠금을 얻은 후 `/sphinx/prod/delivery`로 현재 운영 환경을 식별한다. 서비스 4종의 이미지 변경 도중 실패하거나 마지막 상태 검사가 실패하면 해당 작업이 바꾼 이미지를 역순으로 복원한다. DB 스키마와 데이터는 자동으로 되돌리지 않는다. 실패 시 이전 SHA와 공개 URL의 `/version.txt`, `/health.txt`, `/api/health/ready`를 비교한다.
- 꺼진 상태에서 main 푸시는 승인된 이미지 게시까지만 진행한다. 설정 조회 권한 오류는 실패로 처리한다. 다음 `start`에서 최신 커밋의 정확한 이미지가 없으면 기동을 중단한다. 인프라·차트·시크릿 변경은 앱 이미지 푸시만으로 반영되지 않는다.
- 중단된 작업은 우선 `status`와 해당 AWS 작업을 대조한다. 현재 단계를 확인한 뒤 같은 설정으로 `start` 또는 `stop`을 재실행한다. 권한 만료, SSM 실패, Terraform 상태 저장 실패 시 비용이 남을 수 있다. GitHub 실행, SSM 작업과 로컬 Terraform 프로세스가 끝났는지 확인하기 전에 잠금을 지우지 않는다. 상태에서 사라진 과금 자원이 있는지 소유 태그와 리소스 ID도 대조한다.
- 복구 연습은 별도 RDS로 시점 복원을 실행한 후 제출물의 S3 버전과 DB의 해시를 비교한다. 기존 운영 RDS에 덮어쓰지 않는다. 장애 전환 시간과 누락 데이터 범위를 기록하고 검증에 사용한 복제본만 별도로 회수한다.

## 비공개 리허설

```powershell
$revision = git rev-parse origin/dev
.\infra\eks\prod.ps1 rehearse -Revision $revision
```

유료 자원을 사용한다. 같은 SHA로 검증해 둔 dev 이미지 5개가 필요하다. 운영 클러스터가 이미 있으면 중단한다. 리허설 중에는 실제 사용자·운영 시크릿·외부 도메인을 연결하지 않는다. 내부 ALB와 일시적인 테스트 인증서, 별도 소형 단일 AZ DB와 Redis, NAT 1개를 사용한다. 서비스 노드와 Pod는 두 AZ에 배치한다.

정상 종료와 실패 모두 전용 자원 정리를 시도한다. 실행 초기에 표시한 10자리 리허설 ID를 보관한다. 중단된 리허설에서만 아래 명령으로 조회하고 회수한다. 영구 운영 데이터 삭제는 지원하지 않는다.

```powershell
.\infra\eks\prod.ps1 status -TrialId <리허설ID>
.\infra\eks\prod.ps1 cleanup -TrialId <리허설ID>
```

실제 검증 범위는 S3 버전 쓰기·읽기·검증·삭제, DB 역할과 TLS, 테스트 로그인 차단, gVisor 격리, 서비스 복제본, HPA 최소 복제 수 변경, 상태 확인 요청 100개 및 API Pod 교체다. **100명 동시 응시**, 실제 OAuth·유료 모델, AZ 장애, 운영 백업 복원, main의 GitHub OIDC 실배포는 별도 검증 대상이다.

## 감시와 비용

- 운영 전용 관측 역할에 운영 EKS 조회 및 필요한 예산 읽기 권한을 부여한다. PlayGround에서 비공개 EKS까지의 실제 경로를 확인하고 `monitor`에 `role`과 `private_cidr` 단일 사설 IP /32를 지정한다. 이 설정은 두 VPC의 라우팅을 자동으로 연결하지 않는다.
- [관측 구성](../monitoring)에서 기존 dev 수집기는 9477을 유지한다. 운영에는 `sphinx-observe-prod.service`와 `/etc/sphinx-observe/monitor-prod.env`를 사용한다. `AWS_ACCOUNT_ID`, `AWS_CONFIG_FILE`, `AWS_PROFILE`, `BUDGET_NAME`, `SPHINX_ORIGIN`, `EXPECT_PROD`를 지정한다. 실행을 기대하면 `true`, 계획 중지 전에는 `false`로 바꾸고 수집기를 재시작한다. 수집 도중에는 운영 서비스당 2개 이상이 준비됐는지 확인한다.
- 운영 수집기가 준비되면 PlayGround의 `targets/prod.json.example`을 `targets/prod.json`으로 복사한다. Prometheus가 127.0.0.1의 9478을 추가한다. 네트워크 경로, 지표와 알림 수신을 테스트한다. 알림 전달은 승인된 수신처를 연결해야 한다.
- [PlayGround 장애 경보](../monitoring/playground-health.yml)는 기존 EC2의 상태 검사 실패 또는 지표 누락을 서버 밖에서 감지하는 선택형 CloudFormation 템플릿이다. 실제 인스턴스와 승인된 SNS 주제가 필요하다. 프로세스만 멈춘 상태는 별도 외부 상태 점검이 필요하다.
- [서울 리전 비용 예시](COST.md)는 운영 DB를 유지할 때와 전체 서버를 켰을 때를 구분한다. 예산 알림은 강제 과금 상한이 아니다. 동시 응시 목표는 실제 EC2 할당량, 대기열 제한과 부하 시험 결과를 함께 보고 정한다.
