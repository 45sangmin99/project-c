# 배포 권한과 데이터 경계

기반 관리자는 개발과 운영의 역할 및 신뢰 대상을 따로 검토한다. 이 저장소는 역할 ARN을 입력받고 IAM 역할이나 사용자 액세스 키를 만들지 않는다. 아래 표는 계정별 정책과 권한 경계를 검토할 때의 기준이다.

| 주체 | 허용 범위 | 제외하는 권한 |
| --- | --- | --- |
| 기반 관리자 | 승인한 네트워크와 데이터, 상태 버킷, 선택한 예산 및 복구 작업을 별도 검토로 관리 | 애플리케이션에 관리자 계정 제공 |
| GitHub 읽기 환경 | 서울 개발 EKS 목록·설명, 본인 계정 확인 | 변경·삭제, DB 이관, 배포 키 읽기 |
| GitHub 이미지 환경 | 지정 ECR 저장소의 레이어 검사·업로드와 digest 조회, 개인 CLI 이미지에만 검토된 설치 파일 객체 읽기 | ECR 삭제와 배포 실행 |
| GitHub 개발 실행 환경 | 개발 상태 파일 및 잠금, 서울의 개발 실행 자원 생성·조회·회수, 지정 역할만 PassRole, 지정 배포 비밀 읽기, 개발 DB 운영 뷰와 차단 표, 개발 결과 기록, 임시 예약 | 기반 상태, 운영 상태, RDS·버킷·레지스트리 삭제와 IAM 정책 변경 |
| 외부 예약 역할 | `sphinx-dev-check-cleanup`에 대한 CodeBuild StartBuild | 다른 프로젝트와 EKS 조작 |
| 외부 CodeBuild 회수 | 전용 이미지 읽기, 관리 VPC 연결, 개발 DB의 운영 뷰·실행 장부, 해당 실행의 임시 예약 확인·취소, EKS 조회 및 `sphinx:checks` 그룹, 제출 검증 | 공용 클러스터·노드·dev Namespace 제거, Terraform 상태 변경 |
| 모니터링 | 개발 예산과 EKS 조회, 선택한 읽기 전용 RBAC, 노드·서비스·Job 상태 지표 | Secret, 개인 로그와 제출물 읽기 |
| 서비스·응시 노드 | 노드 등록, 승인한 이미지 pull, 서비스에 필요한 Pod Identity Agent | 애플리케이션 버킷과 DB 자격, 다른 역할 직접 위임 |
| CNI, Karpenter, Cluster Autoscaler, 로드 밸런서 컨트롤러 | 각 컨트롤러의 전용 Pod Identity, 승인된 클러스터 태그·서브넷·노드 역할·대상 그룹 | 다른 클러스터와 공유 DB·제출물 접근 |
| 웹·API·Worker | 각각 지정한 네임스페이스·서비스 계정·DB 역할과 해당 업무의 객체 경로 | 다른 환경의 DB와 비공개 데이터 |
| 중계 | DB의 현재 배정·티켓·로그인 검증, Redis, 해당 Gateway | Kubernetes API와 S3 데이터 권한 |
| Workspace Worker | 응시 네임스페이스의 Job 생성·조회·삭제, Pod 목록 조회, 수집용 Secret 생성 | Secret 읽기, 직접 Pod 실행·exec, 서비스 네임스페이스 변경 |
| 응시 Pod | 개인 실습 인터넷, DNS, 수집 주소, Gateway 연결, 짧은 수명의 지정 객체 요청 | AWS 역할·서비스 계정 토큰, 사설망과 다른 응시 Pod 접근 |

## 경로별 확인

- GitHub OIDC의 audience는 `sts.amazonaws.com`으로 제한하고 subject는 `repo:45sangmin99/project-c:environment:<보호 환경>`과 정확히 일치시킨다. 환경별 승인과 브랜치 보호를 함께 적용한다. 코드 변경 권한만으로 보호 환경을 통과할 수 없게 한다. 관리 실행기는 일반 PR 실행기에 등록하지 않는다.
- 개발 상태 버킷의 목록 조회는 해당 prefix로 제한한다. 상태 객체에는 GetObject·PutObject를 허용하고 DeleteObject는 정확한 `.tflock`에만 준다. 운영과 기반에는 별도 버킷 정책과 역할을 쓴다. 개발 실행 역할에 개발 클러스터 초기화 권한이 있으므로 수동 실행 전에 계획과 입력값을 검토한다.
- 응시 데이터는 전용 비공개 버킷의 `workspaces/<응시 ID>/`로 나뉜다. 서버의 발급·검증과 Worker 정리에 필요한 경로만 허용한다. 버전이 있는 버킷에서 포기·미완료를 지우는 Worker에는 해당 prefix의 ListBucketVersions와 DeleteObjectVersion도 필요하다. 자동 회수에서 제출 manifest를 읽고 실제 파일·행동 묶음은 HEAD로 검증한다. S3의 HEAD 권한은 GetObject와 겹치므로 운영 버킷을 연결하지 않는다.
- 개발용 초기 자료 읽기는 아래 예시를 전용 공개 자료 버킷에 적용한다. 실제 승인된 문제만 공유하고 복제 대상에서 회원·제출·평가·비공개 자료를 제외한다. 이 역할에 상위 경로 쓰기나 운영 DB 접속을 허용하지 않는다.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "ReadApprovedStarterFiles",
    "Effect": "Allow",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::APPROVED-MATERIALS/practice-materials/APPROVED-ID/shared/*"
  }]
}
```

- 측정 보고서는 `load-results/dev/<실행 ID>/measurements.json`만 기록한다. AWS 측정 단가에 사용한 기준일을 함께 둔다. 응시자 세션 값과 원문 응답은 보고서에 넣지 않는다.
- 예약은 `sphinx-dev-checks/check-<실행 ID>`로 제한한다. 매일 점검하는 공용 예약에 임시 회수 역할의 삭제 권한을 주지 않는다. AWS API에서 리소스 태그 조건을 지원하지 않는 작업도 있으므로 역할 경계, 별도 상태 버킷, 실행 전 소유권 검사와 회수 후 인벤토리 대조를 함께 적용한다.
- Kubernetes에서 Secret 생성과 Job 생성은 강한 권한이다. Worker만 응시 전용 네임스페이스에 배포할 수 있게 하고 응시 서비스 계정에는 권한과 토큰을 주지 않는다. 수집 비밀은 Sidecar에만 전달한다. 한 Pod 안의 네트워크는 공유하므로 수집 주소에서 별도로 토큰과 현재 배정 UID를 검증한다.
