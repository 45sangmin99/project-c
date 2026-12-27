import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const region = 'ap-northeast-2';
const clusterName = 'sphinx-judge-dev';

export function verify(kind, response, env = {}) {
  const errors = [];
  const check = (ok, message) => {
    if (!ok) errors.push(message);
  };

  if (kind === 'ecs') {
    const c = response.clusters?.[0];
    if (response.failures?.length || response.clusters?.length !== 1 || !c) {
      return ['클러스터 1개를 정상 조회했는지 확인하세요.'];
    }
    check(
      c.clusterName === clusterName &&
        c.clusterArn?.startsWith(`arn:aws:ecs:${region}:`),
      '클러스터 이름 또는 리전 불일치',
    );
    check(c.status === 'ACTIVE', '클러스터 미활성');
    check(
      [
        c.activeServicesCount,
        c.runningTasksCount,
        c.pendingTasksCount,
        c.registeredContainerInstancesCount,
      ].every((n) => n === 0),
      '서비스, 태스크 또는 EC2 연결 확인 필요',
    );
    check(
      c.capacityProviders?.every((p) =>
        ['FARGATE', 'FARGATE_SPOT'].includes(p),
      ),
      'Fargate 이외의 용량 공급자 또는 정보 누락',
    );
    check(
      c.settings?.some(
        (s) => s.name === 'containerInsights' && s.value === 'disabled',
      ),
      'Container Insights 비활성 확인 필요',
    );
    check(
      !c.serviceConnectDefaults?.namespace,
      'Service Connect 기본 네임스페이스 확인 필요',
    );
    return errors;
  }

  if (!env.EXPECTED_VPC_ID || !env.DB_SG_ID)
    return ['EXPECTED_VPC_ID와 DB_SG_ID를 지정하세요.'];
  if (kind === 'sg') {
    const s = response.SecurityGroups?.[0];
    if (response.SecurityGroups?.length !== 1 || !s)
      return ['전용 DB 보안 그룹 1개를 조회하세요.'];
    check(
      s.VpcId === env.EXPECTED_VPC_ID &&
        s.GroupId === env.DB_SG_ID &&
        s.GroupName !== 'default',
      'VPC 또는 전용 보안 그룹 불일치',
    );
    if (!env.APP_SG_ID) {
      check(
        s.IpPermissions?.length === 0,
        '앱 연결 전에는 인바운드 규칙을 두지 않습니다.',
      );
    } else {
      const rule = s.IpPermissions?.[0];
      check(
        s.IpPermissions?.length === 1 &&
          rule?.IpProtocol === 'tcp' &&
          rule.FromPort === 5432 &&
          rule.ToPort === 5432 &&
          env.APP_SG_ID !== s.GroupId &&
          rule.UserIdGroupPairs?.length === 1 &&
          rule.UserIdGroupPairs[0].GroupId === env.APP_SG_ID &&
          !rule.IpRanges?.length &&
          !rule.Ipv6Ranges?.length &&
          !rule.PrefixListIds?.length,
        '앱 보안 그룹에서 들어오는 TCP 5432만 허용하세요.',
      );
    }
    return errors;
  }

  if (kind !== 'rds') return ['검사 대상은 ecs, rds, sg 중 하나입니다.'];
  const db = response.DBInstances?.[0];
  if (response.DBInstances?.length !== 1 || !db)
    return ['RDS 인스턴스 1개를 조회하세요.'];
  const group = db.DBSubnetGroup;
  const zones = group?.Subnets?.map(
    (subnet) => subnet.SubnetAvailabilityZone?.Name,
  ).sort();
  check(
    env.DB_ID &&
      db.DBInstanceIdentifier === env.DB_ID &&
      db.DBInstanceStatus === 'available',
    'DB 식별자 또는 준비 상태 불일치',
  );
  check(
    group?.VpcId === env.EXPECTED_VPC_ID &&
      zones?.join(',') === 'ap-northeast-2a,ap-northeast-2c',
    'DB 서브넷 그룹 VPC 또는 AZ 불일치',
  );
  check(
    db.VpcSecurityGroups?.length === 1 &&
      db.VpcSecurityGroups[0].VpcSecurityGroupId === env.DB_SG_ID &&
      db.VpcSecurityGroups[0].Status === 'active',
    'DB 보안 그룹 연결 불일치',
  );
  check(
    db.PubliclyAccessible === false && db.Endpoint?.Port === 5432,
    '비공개 TCP 5432 설정 확인 필요',
  );
  check(
    db.Engine === 'postgres' &&
      db.EngineVersion?.startsWith('17.') &&
      db.DBInstanceClass === 'db.t4g.micro' &&
      db.MultiAZ === false,
    'PostgreSQL 17 Single-AZ db.t4g.micro 확인 필요',
  );
  check(
    db.StorageType === 'gp3' &&
      db.AllocatedStorage === 20 &&
      db.StorageEncrypted === true,
    '암호화된 gp3 20 GiB 확인 필요',
  );
  check(
    !db.MaxAllocatedStorage &&
      !db.MonitoringInterval &&
      db.DatabaseInsightsMode !== 'advanced' &&
      !(db.PerformanceInsightsRetentionPeriod > 7),
    '스토리지 자동 확장 및 추가 모니터링 설정 확인 필요',
  );
  check(
    db.MasterUserSecret?.SecretStatus === 'active',
    '관리형 마스터 보안 암호 상태 확인 필요',
  );
  check(
    db.BackupRetentionPeriod >= 7 && db.DeletionProtection === true,
    '백업 7일 이상 및 삭제 방지 확인 필요',
  );
  return errors;
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    const errors = verify(
      process.argv[2],
      JSON.parse(readFileSync(0, 'utf8')),
      process.env,
    );
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('조회 결과가 기준을 통과했습니다.');
    }
  } catch {
    console.error('AWS 조회 응답 JSON을 확인하세요.');
    process.exitCode = 1;
  }
}
