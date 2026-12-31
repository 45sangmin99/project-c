// 전환 이전에 배정된 Fargate 작업을 보존하는 기존 배포 전용 어댑터.
import {
  DescribeTasksCommand,
  ECSClient,
  ListTasksCommand,
  RunTaskCommand,
  StopTaskCommand,
} from '@aws-sdk/client-ecs';

import type { WorkspaceConfig } from './workspace-config.js';
import { type Task, fail, required } from './workspace-policy.js';
import { route, type RuntimeState } from './runtime-state.js';
export class EcsRuntime {
  private readonly ecs: ECSClient;
  constructor(config: WorkspaceConfig) {
    this.ecs = new ECSClient({
      region: config.region,
      maxAttempts: 2,
      requestHandler: { requestTimeout: 10000, connectionTimeout: 3000 },
    });
  }
  close(): void {
    this.ecs.destroy();
  }
  async launch(t: Task): Promise<string> {
    const environment = [
      { name: 'ATTEMPT_ID', value: t.attemptId },
      { name: 'GENERATION', value: String(t.generation) },
    ];
    const result = await this.ecs.send(
      new RunTaskCommand({
        cluster: required(t.cluster),
        taskDefinition: required(t.definition),
        clientToken: t.launchId,
        startedBy: t.launchId,
        count: 1,
        launchType: 'FARGATE',
        tags: [{ key: 'SphinxPurpose', value: 'personal-practice' }],
        networkConfiguration: {
          awsvpcConfiguration: {
            assignPublicIp: 'ENABLED',
            subnets: [required(t.subnet)],
            securityGroups: [required(t.securityGroup)],
          },
        },
        overrides: {
          containerOverrides: ['gateway', 'sidecar'].map((name) => ({
            name,
            environment,
          })),
        },
      }),
    );
    return required(result.tasks?.[0]?.taskArn);
  }
  async findRequested(t: Task): Promise<string | null> {
    const found = await this.ecs.send(
      new ListTasksCommand({
        cluster: required(t.cluster),
        startedBy: t.launchId,
      }),
    );
    const ids = found.taskArns ?? [];
    if (ids.length > 1)
      fail('TASK_CONFLICT', '같은 요청의 태스크가 여러 개입니다.', 503);
    return ids[0] ?? null;
  }
  async describe(t: Task): Promise<RuntimeState> {
    const taskId = required(t.taskId);
    const result = await this.ecs.send(
      new DescribeTasksCommand({
        cluster: required(t.cluster),
        tasks: [taskId],
      }),
    );
    const task = result.tasks?.find(
      (current) =>
        current.taskArn === taskId && current.startedBy === t.launchId,
    );
    if (!task) {
      if (
        result.failures?.some((f) => f.reason === 'MISSING') &&
        Date.now() - t.createdAt.getTime() > 60000
      )
        return { state: 'stopped' };
      return { state: 'pending', stage: 'placing' };
    }
    // 운영자가 원인을 확인한 종료만 분류한다. OOM, exit 137 자체로 귀책을 결정하지 않는다.
    if (task.lastStatus === 'STOPPED' || task.desiredStatus === 'STOPPED')
      return {
        state: 'stopped',
        confirmedLimit:
          task.stopCode === 'UserInitiated' &&
          task.stoppedReason === 'SPHINX_CONFIRMED_USER_RESOURCE_LIMIT',
      };
    // Fargate는 자리를 찾는 동안 PROVISIONING이고, PENDING이 되면 이미지를 내려받는다.
    if (task.lastStatus !== 'RUNNING')
      return {
        state: 'pending',
        stage: task.lastStatus === 'PENDING' ? 'downloading' : 'placing',
      };
    if (
      task.containers?.some(
        (c) => c.name === 'sidecar' && c.lastStatus === 'STOPPED',
      )
    )
      return { state: 'collector-stopped' };
    const ip = task.attachments
      ?.flatMap((a) => a.details ?? [])
      .find((d) => d.name === 'privateIPv4Address')?.value;
    const verified = route.parse({ taskId, ip, generation: t.generation });

    return { state: 'ready', route: verified };
  }

  async stop(t: Task): Promise<void> {
    if (t.taskId) {
      const state = await this.describe(t);
      if (state.state !== 'stopped') {
        await this.ecs.send(
          new StopTaskCommand({
            cluster: required(t.cluster),
            task: t.taskId,
            reason: 'Practice workspace closed',
          }),
        );
      }
    }
  }
}
