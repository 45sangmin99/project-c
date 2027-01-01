# 운영 환경의 추가 비용

서울 리전, 월 730시간, 온디맨드, 환율 1달러당 1,400원으로 계산한 예시다. 기존 개발 인프라와 공유 RDS의 고정비는 아래 합계에서 제외한다. 실제 청구액은 사용량·세금·크레딧·환율에 따라 달라진다.

| 운영 방식 | 월 추가 비용 | 원화 환산 |
|---|---:|---:|
| 기존 RDS 안에 운영 DB만 추가하고 할당 용량 유지 | 인스턴스·디스크 고정비 $0 | 0원 |
| 운영 기반 준비 후 `stop` 상태 유지 | $3.65 | 약 5,100원 |
| 서비스 노드 2대와 운영 클러스터 상시 실행 | $592.03 | 약 82만 9천 원 |

공유 [RDS PostgreSQL](https://aws.amazon.com/rds/postgresql/pricing/)은 db.t4g.micro Single-AZ 1대와 gp3 20GB 기준으로 월 $20.87이다. 시간당 $0.025 × 730시간과 GB당 $0.131 × 20GB를 한 번만 계산한다. 데이터베이스를 하나 더 만들어도 같은 인스턴스와 할당된 디스크를 쓴다. 용량 확장, 추가 백업, CPU 초과 크레딧과 가용 영역 간 통신 비용은 달라질 수 있다.

`stop`은 공유 RDS를 계속 실행한다. 아래 첫 세 항목은 운영 파일 10GB, 이미지 10GB, 운영용 시크릿 6개를 이미 보관 중인 경우다. 실제 배포 전이라면 만든 항목과 저장한 양만 반영한다.

## 상시 실행 시 세부 금액

| 항목 | 가정과 단가 | 월 USD |
|---|---|---:|
| [S3 Standard](https://aws.amazon.com/s3/pricing/) | 10GB × $0.025 | 0.25 |
| [ECR](https://aws.amazon.com/ecr/pricing/) | 10GB × $0.10 | 1.00 |
| [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) | 6개 × $0.40 | 2.40 |
| [EKS](https://aws.amazon.com/eks/pricing/) | 표준 지원 클러스터 시간당 $0.10 | 73.00 |
| [서비스 EC2](https://aws.amazon.com/ec2/pricing/on-demand/) | t3.xlarge 2대 × 시간당 $0.208 | 303.68 |
| 관리 EC2 | t3.small 1대 × 시간당 $0.026 | 18.98 |
| [EBS](https://aws.amazon.com/ebs/pricing/) | gp3 76GB × $0.0912 | 6.93 |
| [NAT Gateway](https://aws.amazon.com/vpc/pricing/) | 2개 × 시간당 $0.059 | 86.14 |
| [공인 IPv4](https://aws.amazon.com/vpc/pricing/) | NAT와 ALB 4개 가정 × 시간당 $0.005 | 14.60 |
| [ALB](https://aws.amazon.com/elasticloadbalancing/pricing/) | 시간당 $0.0225 | 16.43 |
| [ElastiCache](https://aws.amazon.com/elasticache/pricing/) | cache.t4g.small 2대 × 시간당 $0.047 | 68.62 |

운영 S3와 개발 S3를 분리한다. 파일의 이전 버전도 실제 보관량에 포함한다. 비공개 리허설은 실행 중 별도 소형 RDS를 사용하고 종료 시 폐기한다.

응시 노드, 늘어난 서비스 노드, 모델 호출, CPU 초과 크레딧, NAT 처리량, ALB LCU, 데이터 전송, 추가 백업, 로그와 지표, API 요청, 도메인과 DNS, 옵션 알림은 위 표에서 제외했다. 단가를 갱신할 때 [AWS Price List](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/price-changes.html)에서 서울 리전의 같은 인스턴스·엔진·배치 형태를 비교한다. 실제 청구는 AWS 결제 내역에서 확인한다.
