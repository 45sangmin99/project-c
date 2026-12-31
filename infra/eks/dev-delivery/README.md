# 공용 dev의 서비스 배포

일반적인 팀 작업은 dev 대상 PR과 병합으로 끝난다. [워크플로](../../../.github/workflows/dev-site.yml)는 dev에 반영된 커밋만 배포한다. 별도 빌드 서버나 장기 AWS 키를 사용하지 않는다.

## 최초 연결 또는 재생성

1. 운영자만 이 디렉터리의 Terraform을 실행한다. dev 런타임과 다른 상태 키를 사용한다. dev EKS가 정상이고 기존 HTTPS 서버와 같은 계정의 VPC 피어링이 연결돼 있어야 한다.
2. 비공개 설정 파일에 `account_id`, `runtime_id`, `edge_id`, `peering_id`, `worker_subnets`를 전달한다. 두 프라이빗 서브넷, 기존 입구의 단일 사설 주소, 443 경로와 고정 SSM 목적지를 검토한다. OIDC의 저장소와 소유자 ID, 브랜치는 고정돼 있다.
3. GitHub 변수 `PROJECT_C_DEV_ROLE_ARN`은 기존 dev 계정 번호만 확인하는 데 사용하며 `PROJECT_C_DEV_INSTANCE_ID`는 HTTPS 서버를 지정한다. 신규 배포는 `SphinxDevEksRelease`만 사용한다. 세션 문서에 원격 명령이나 대상 주소를 인자로 넘길 수 없다.
4. 운영자 컨텍스트를 확인하고 기존 앱 네 개에 대한 접근 정책을 적용한다. 서비스 Pod에 주입하는 설정과 응시 이미지, 데이터베이스는 별도 관리한다.

```bash
terraform init -lockfile=readonly -backend-config="bucket=$RUNTIME_STATE_BUCKET"
terraform plan -var-file="$DEV_DELIVERY_VARS" -out="$REVIEWED_PLAN"
# 리소스와 계정을 검토하고 승인한 계획만 적용한다.
terraform apply "$REVIEWED_PLAN"
test "$(kubectl config current-context)" = sphinx-dev
[[ "$ACCOUNT" =~ ^[0-9]{12}$ ]] && sed "s/ACCOUNT_ID/$ACCOUNT/g" release-access.yaml | kubectl apply --server-side --field-manager=sphinx-service-delivery -f -
```

## 검증과 복구

- dev 커밋이 이미 바뀌었거나 기존 앱이 준비되지 않았다면 시작하지 않는다. 실패 시 이전 다이제스트를 역순 적용한다. 강제 취소, 동시 운영자 변경, 네트워크 단절은 수동 확인이 필요하다.
- `kubectl -n dev get deployment api worker relay web`과 [주소 확인 절차](../../../deploy/README.md)를 사용한다. 배포 권한은 다른 네임스페이스나 Secret 조회에 사용할 수 없다. 배포 가능한 앱 코드는 각 앱의 권한으로 동작하므로 신뢰한 코드만 병합한다.
- 현재 입구의 Nginx가 HTTPS와 WebSocket을 ALB로 전달한다. ALB는 기존 입구에서만 접근한다. 공개 범위나 인증서가 달라지면 해당 설정을 별도로 확인한다.

## 회수 순서

클러스터 전체를 회수하면 웹도 중지된다. 상시 dev를 사용하는 동안에는 종료하지 않는다. 회수 승인을 받으면 새 배포와 신규 응시를 먼저 중단하고 진행 중인 응시, 제출과 저장 결과를 확인한다. 별도 관리 연결을 확보한 후 이 디렉터리에서 동일한 상태 키로 `terraform plan -destroy`를 검토하고 적용해 배포 경로를 먼저 회수한다. 그 후 런타임 절차를 따른다. 기존 데이터, 기반 설정, 상태 저장소는 보존한다. 클러스터를 재생성할 때는 변경된 엔드포인트와 인증서를 확인하고 위 단계를 다시 진행한다.
