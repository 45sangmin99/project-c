import assert from 'node:assert/strict';
import test from 'node:test';
import { verify } from './verify.mjs';

const env = { EXPECTED_VPC_ID: 'expected', DB_SG_ID: 'database', DB_ID: 'db' };
const empty = {
  clusterName: 'sphinx-judge-dev',
  clusterArn: 'arn:aws:ecs:ap-northeast-2:example:cluster/sphinx-judge-dev',
  status: 'ACTIVE',
  activeServicesCount: 0,
  runningTasksCount: 0,
  pendingTasksCount: 0,
  registeredContainerInstancesCount: 0,
  capacityProviders: ['FARGATE'],
  settings: [{ name: 'containerInsights', value: 'disabled' }],
};
const db = {
  DBInstanceIdentifier: env.DB_ID,
  DBInstanceStatus: 'available',
  DBSubnetGroup: {
    VpcId: env.EXPECTED_VPC_ID,
    Subnets: ['ap-northeast-2a', 'ap-northeast-2c'].map((Name) => ({
      SubnetAvailabilityZone: { Name },
    })),
  },
  VpcSecurityGroups: [{ VpcSecurityGroupId: env.DB_SG_ID, Status: 'active' }],
  PubliclyAccessible: false,
  Endpoint: { Port: 5432 },
  Engine: 'postgres',
  EngineVersion: '17.12',
  DBInstanceClass: 'db.t4g.micro',
  MultiAZ: false,
  StorageType: 'gp3',
  AllocatedStorage: 20,
  StorageEncrypted: true,
  MasterUserSecret: { SecretStatus: 'active' },
  BackupRetentionPeriod: 7,
  DeletionProtection: true,
};

test('빈 서울 Fargate 클러스터만 통과한다', () => {
  assert.deepEqual(verify('ecs', { clusters: [empty] }), []);
  for (const patch of [
    { clusterArn: 'arn:aws:ecs:wrong-region:example' },
    { capacityProviders: ['ec2'] },
    { settings: [{ name: 'containerInsights', value: 'enhanced' }] },
    { serviceConnectDefaults: { namespace: 'example' } },
    { activeServicesCount: 1 },
    { pendingTasksCount: 1 },
    { runningTasksCount: 1 },
    { registeredContainerInstancesCount: 1 },
  ])
    assert.ok(verify('ecs', { clusters: [{ ...empty, ...patch }] }).length);
  assert.ok(
    verify('ecs', { clusters: [], failures: [{ reason: 'MISSING' }] }).length,
  );
});

test('비공개 단일 AZ DB의 스토리지, 보안, 복구 조건을 확인한다', () => {
  const inspect = (patch) =>
    verify('rds', { DBInstances: [{ ...db, ...patch }] }, env);
  assert.deepEqual(inspect({}), []);
  for (const patch of [
    { DBSubnetGroup: { ...db.DBSubnetGroup, VpcId: 'other' } },
    {
      DBSubnetGroup: {
        ...db.DBSubnetGroup,
        Subnets: db.DBSubnetGroup.Subnets.slice(0, 1),
      },
    },
    { VpcSecurityGroups: [] },
    { PubliclyAccessible: true },
    { EngineVersion: '18.3' },
    { MultiAZ: true },
    { StorageEncrypted: false },
    { StorageType: 'gp2' },
    { MaxAllocatedStorage: 1000 },
    { MonitoringInterval: 60 },
    { DatabaseInsightsMode: 'advanced' },
    { PerformanceInsightsRetentionPeriod: 31 },
    { MasterUserSecret: undefined },
    { DeletionProtection: false },
    { BackupRetentionPeriod: 0 },
  ])
    assert.ok(inspect(patch).length);
});

test('기본은 인바운드 없음, 지정 후에도 앱 그룹의 TCP 5432만 허용한다', () => {
  const rule = {
    IpProtocol: 'tcp',
    FromPort: 5432,
    ToPort: 5432,
    UserIdGroupPairs: [{ GroupId: 'app' }],
  };
  const inspect = (rules, app) =>
    verify(
      'sg',
      {
        SecurityGroups: [
          {
            VpcId: env.EXPECTED_VPC_ID,
            GroupId: env.DB_SG_ID,
            GroupName: 'dedicated',
            IpPermissions: rules,
          },
        ],
      },
      { ...env, APP_SG_ID: app },
    );
  assert.deepEqual(inspect([]), []);
  assert.deepEqual(inspect([rule], 'app'), []);
  assert.ok(inspect([rule]).length);
  assert.ok(inspect([rule], 'other').length);
  assert.ok(inspect([rule, rule], 'app').length);
  for (const extra of [
    { IpRanges: [{}] },
    { Ipv6Ranges: [{}] },
    { PrefixListIds: [{}] },
    { UserIdGroupPairs: [{ GroupId: 'app' }, { GroupId: 'other' }] },
    { ToPort: 6000 },
  ])
    assert.ok(inspect([{ ...rule, ...extra }], 'app').length);
});
