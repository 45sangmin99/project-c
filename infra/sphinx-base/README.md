# Sphinx 개발 기반 확인

기존 자원을 콘솔이나 조회 명령으로 먼저 확인한다. 이 디렉터리에는 생성·변경·삭제 명령이 없다. 빈 ECS 클러스터는 RDS와 독립적으로 확인할 수 있다. RDS와 Secrets Manager는 사용료가 발생한다.

## 중복과 잘못된 연결 방지

1. AWS 계정과 서울 리전(`ap-northeast-2`)을 확인한다. 조회 권한이 없으면 존재 여부가 미확정이다. 이름이 같은 스택, 생성 중인 인스턴스, 보존한 스냅샷도 먼저 대조한다.
2. ECS의 `sphinx-judge-dev`는 Fargate 전용이다. 초기 상태는 서비스, 실행·대기 태스크, 등록 EC2 모두 0개다. Container Insights, 기본 Service Connect 네임스페이스와 게이트웨이를 사용하지 않는다. 이 검사는 태스크를 배포하기 전까지만 유효하다.
3. IAM에서 `AWSServiceRoleForECS`, `AWSServiceRoleForRDS` 존재 여부를 확인한다. 첫 사용 시 서비스 연결 역할을 자동 생성할 수 있으므로 승인 범위를 먼저 확인한다.
4. RDS는 기존 `sphinx-judge-vpc`의 프라이빗 서브넷 2개(서울 2a·2c)로 구성한 DB 서브넷 그룹을 사용한다. 실제 라우팅 테이블과 퍼블릭 IP 자동 할당 해제를 확인한다. 서브넷이 두 개여도 DB는 Single-AZ 한 대다.
5. 기준 사양은 PostgreSQL 17, db.t4g.micro, 암호화 gp3 20 GiB, 비공개, 자동 백업 7일 이상, 삭제 방지, Secrets Manager 관리형 마스터 암호다. 자동 스토리지 확장, RDS Proxy, 유료 모니터링과 EC2 자동 연결은 초기안에서 끈다. 폐기 전에 최종 스냅샷과 복구 가능성을 확인한다.
6. DB 전용 보안 그룹만 연결하고 기본 인바운드는 비운다. API 경로를 승인한 뒤에만 API 전용 그룹을 원본으로 TCP 5432를 허용한다. 공용 CIDR, 기본 그룹과 사용자 작업 환경의 접근은 허용하지 않는다. 기존 dev 웹의 Next.js 서버가 API를 함께 처리한다. 다른 VPC의 사설 DB까지 승인된 통신 경로가 별도로 필요하다.

## 읽기 전용 검사

저장소 루트에서 `node --test infra/sphinx-base/verify.test.mjs`로 가상 입력을 검사한다. `verify.mjs`는 표준 입력의 JSON만 읽는다. 실제 조회에는 운영자의 AWS 읽기 권한이 필요하다. 응시자에게는 AWS 계정과 CLI가 필요 없다.

```sh
aws ecs describe-clusters --region ap-northeast-2 --clusters sphinx-judge-dev --include SETTINGS --output json |
  node infra/sphinx-base/verify.mjs ecs
```

RDS 전용 검사는 같은 셸의 환경 변수로 검증할 `EXPECTED_VPC_ID`, `DB_ID`(인스턴스 식별자), `DB_SG_ID`를 지정한다. 인바운드가 비어 있어야 할 때는 `APP_SG_ID`를 미설정으로 두고, 승인된 앱 그룹이 연결됐다면 그 ID를 지정한다. 조회 결과와 환경 변수 값은 저장소에 남기지 않는다.

```sh
aws rds describe-db-instances --region ap-northeast-2 --db-instance-identifier "${DB_ID:?}" --output json |
  node infra/sphinx-base/verify.mjs rds
aws ec2 describe-security-groups --region ap-northeast-2 --group-ids "${DB_SG_ID:?}" --output json |
  node infra/sphinx-base/verify.mjs sg
```

검사 실패 시 설정 차이와 조회 권한을 확인한다. 자동 재생성을 시도하지 않는다. 이 검사는 라우팅, 실제 DB 접속, IAM 권한, 로그인 동작을 보증하지 않는다.

## 기존 project-c DB 이관

- 로컬 Compose는 PostgreSQL 18이다. 17 대상의 복사본에 적용하기 전 [마이그레이션 SQL](../../packages/database/migrations/)과 확장 기능을 검토한다. PostgreSQL 18 전용 `uuidv7()` 사용 여부를 확인한다. 18에서 만든 전체 덤프를 17에 그대로 복원할 수 있다고 가정하지 않는다.
- 관리자는 마스터 암호를 애플리케이션에 전달하지 않는다. 별도의 스키마 소유자 겸 마이그레이션 역할과 API 로그인 역할을 둔다. API에는 해당 DB CONNECT, 스키마 USAGE, 필요한 테이블의 필수 조회·쓰기 권한만 준다. DDL, 역할 관리, DB 생성, 마스터 권한은 부여하지 않는다. 브라우저는 API만 호출한다. [웹 서버 설정](../../docs/desktop-identity.md)을 확인한다.
- 승인된 관리자 경로에서 서버 인증서를 검증하는 TLS로 접속한다. 대상 DB를 가리키는 `DATABASE_URL`과 마이그레이션 역할을 확인한다. 빈 대상은 리뷰한 이력에 따라 `npm run db:migrate`를 한 번 실행한다. 이미 데이터가 있으면 Drizzle 이력과 실제 스키마부터 대조한다. 기존 마이그레이션을 수정하거나 직접 push하지 않는다.
- 원본 백업 후 쓰기를 중지하고 검증한 데이터만 사용자 → 풀이 기록 순으로 옮긴다. 세션 토큰은 이관하지 않고 재로그인시킨다. 사용자와 풀이 수, 외래 키, 중복 계정, 타인 접근 거절과 제출 복구를 검증한다. 통과 후 API 연결을 전환한다. 실패하면 쓰기를 재개하기 전에 원본으로 되돌리고 전환 중 변경된 데이터를 대조한다.
- [저장소 DB 규칙](../../docs/drizzle-convention.md)과 [AWS의 RDS 보안 그룹](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.RDSSecurityGroups.html), [ECS 서비스 연결 역할](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/using-service-linked-roles-for-clusters.html), [RDS 서비스 연결 역할](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.IAM.ServiceLinkedRoles.html)을 참고한다.
