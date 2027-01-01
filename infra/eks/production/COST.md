# 운영 유지비 예시

서울 리전의 운영 환경 한 개를 기준으로 한다. 월 730시간, 온디맨드, 환율 1달러당 1,400원, S3 Standard 10GB, ECR 10GB, Secrets Manager 8개를 가정했다. 개발 환경 비용은 포함하지 않는다. 세금·크레딧·환율에 따라 실제 결제 금액은 달라진다.

| 운영 방식 | 월 추정액 | 원화 환산 |
|---|---:|---:|
| 서비스 노드 2대와 운영 DB를 상시 실행 | $746.26 | 약 104만 5천 원 |
| `stop -KeepDbRunning`으로 서비스만 중지 | $157.88 | 약 22만 1천 원 |
| `stop`을 한 번 실행하고 730시간 경과 | $123.78 | 약 17만 3천 원 |
| DB 연산비를 제외한 보관비 월 환산 | $9.69 | 약 1만 4천 원 |

**한 번 중지해 두면 7일 뒤 RDS가 자동으로 켜진다.** 보관비만 나가는 기간은 최장 168시간이다. 월 $123.78은 남은 562시간에 DB 인스턴스 요금을 적용한 값이다. 정지·시작에 걸리는 시간과 추가 백업은 별도다. [RDS 일시 중지 규칙](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_StopInstance.html)

## 상시 실행 시 세부 금액

| 항목 | 가정과 단가 | 월 USD |
|---|---|---:|
| [RDS PostgreSQL](https://aws.amazon.com/rds/postgresql/pricing/) | db.t4g.medium Multi-AZ 시간당 $0.203 | 148.19 |
| RDS gp3 | 20GB × $0.262 | 5.24 |
| [S3 Standard](https://aws.amazon.com/s3/pricing/) | 10GB × $0.025 | 0.25 |
| [ECR](https://aws.amazon.com/ecr/pricing/) | 10GB × $0.10 | 1.00 |
| [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) | 8개 × $0.40 | 3.20 |
| [EKS](https://aws.amazon.com/eks/pricing/) | 표준 지원 클러스터 시간당 $0.10 | 73.00 |
| [서비스 EC2](https://aws.amazon.com/ec2/pricing/on-demand/) | t3.xlarge 2대 × 시간당 $0.208 | 303.68 |
| 관리 EC2 | t3.small 1대 × 시간당 $0.026 | 18.98 |
| [EBS](https://aws.amazon.com/ebs/pricing/) | gp3 76GB × $0.0912 | 6.93 |
| [NAT Gateway](https://aws.amazon.com/vpc/pricing/) | 2개 × 시간당 $0.059 | 86.14 |
| [공인 IPv4](https://aws.amazon.com/vpc/pricing/) | NAT와 ALB 4개 가정 × 시간당 $0.005 | 14.60 |
| [ALB](https://aws.amazon.com/elasticloadbalancing/pricing/) | 시간당 $0.0225 | 16.43 |
| [ElastiCache](https://aws.amazon.com/elasticache/pricing/) | cache.t4g.small 2대 × 시간당 $0.047 | 68.62 |

DB만 상시 유지하면 디스크 포함 월 $153.43이다. 소형 단일 AZ PostgreSQL db.t4g.micro 한 대와 20GB는 $0.025 × 730 + $0.131 × 20 = $20.87이다. 소형 구성은 일회용 리허설에 쓰며 다중 AZ 장애 전환이 없다. 운영용과 개발용 S3 버킷을 나누면 보존된 파일의 버전, 용량, 요청과 전송량에 따라 요금이 달라진다.

응시 노드, 늘어난 서비스 노드, 모델 호출, CPU 초과 크레딧, NAT 처리량, ALB LCU, 데이터 전송, 추가 백업, 로그와 지표, API 요청, 도메인과 DNS, 옵션 알림은 위 표에서 제외했다. 단가를 갱신할 때 [AWS Price List](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/price-changes.html)에서 서울 리전의 같은 인스턴스·엔진·배치 형태를 비교한다. 실제 청구는 AWS 결제 내역에서 확인한다.
