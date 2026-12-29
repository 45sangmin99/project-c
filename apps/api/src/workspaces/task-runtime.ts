import { isIPv4 } from 'node:net';
import {
  DescribeTasksCommand,
  ECSClient,
  ListTasksCommand,
  RunTaskCommand,
  StopTaskCommand,
} from '@aws-sdk/client-ecs';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createClient } from 'redis';
import { z } from 'zod';
import { WorkspaceConfig } from './workspace-config.js';
import { type Attempt, type Task, fail, required } from './workspace-policy.js';

function isPrivate(value: string): boolean {
  return (
    isIPv4(value) &&
    /^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/.test(value)
  );
}
const route = z.object({
  ip: z.string().refine(isPrivate),
  taskId: z.string(),
  generation: z.int(),
});
type Route = z.infer<typeof route>;
type RuntimeState =
  | { state: 'pending'; stage: 'placing' | 'downloading' }
  | { state: 'collector-stopped' }
  | { state: 'stopped'; confirmedLimit?: boolean }
  | { state: 'ready'; route: Route };
const key = (id: string) => 'sphinx:workspace:' + id;

@Injectable()
export class TaskRuntime implements OnApplicationShutdown {
  private readonly ecs: ECSClient;
  private readonly cache?: ReturnType<typeof createClient>;
  private readonly logger = new Logger(TaskRuntime.name);
  constructor(config: WorkspaceConfig) {
    this.ecs = new ECSClient({
      region: config.region,
      maxAttempts: 2,
      requestHandler: { requestTimeout: 10000, connectionTimeout: 3000 },
    });
    if (config.enabled && config.redisUrl) {
      this.cache = createClient({
        url: config.redisUrl,
        disableOfflineQueue: true,
        socket: { connectTimeout: 1200, reconnectStrategy: false },
      });
      this.cache.on('error', () =>
        this.logger.warn('Redis 연결 실패. ECS에서 경로를 확인합니다.'),
      );
    }
  }
  onApplicationShutdown(): void {
    this.ecs.destroy();
    if (this.cache?.isOpen) this.cache.destroy();
  }

  async launch(t: Task): Promise<string> {
    const environment = [
      { name: 'ATTEMPT_ID', value: t.attemptId },
      { name: 'GENERATION', value: String(t.generation) },
    ];
    const result = await this.ecs.send(
      new RunTaskCommand({
        cluster: t.cluster,
        taskDefinition: t.definition,
        clientToken: t.launchId,
        startedBy: t.launchId,
        count: 1,
        launchType: 'FARGATE',
        tags: [{ key: 'SphinxPurpose', value: 'personal-practice' }],
        networkConfiguration: {
          awsvpcConfiguration: {
            assignPublicIp: 'ENABLED',
            subnets: [t.subnet],
            securityGroups: [t.securityGroup],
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
      new ListTasksCommand({ cluster: t.cluster, startedBy: t.launchId }),
    );
    const ids = found.taskArns ?? [];
    if (ids.length > 1)
      fail('TASK_CONFLICT', '같은 요청의 태스크가 여러 개입니다.', 503);
    return ids[0] ?? null;
  }
  async describe(t: Task): Promise<RuntimeState> {
    const taskId = required(t.taskId);
    const result = await this.ecs.send(
      new DescribeTasksCommand({ cluster: t.cluster, tasks: [taskId] }),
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
    await this.cached((c) =>
      c.set(key(t.attemptId), JSON.stringify(verified), { EX: 60 }),
    );
    return { state: 'ready', route: verified };
  }
  async resolve(w: Attempt, t: Task, refresh = false): Promise<Route> {
    if (
      !w.taskId ||
      t.taskId !== w.taskId ||
      t.generation !== w.generation ||
      t.closedAt ||
      t.attemptId !== w.id
    ) {
      fail('STALE', '작업 환경이 변경되었습니다. 다시 연결해 주세요.', 503);
    }
    if (!refresh) {
      const cached = await this.cached((c) => c.get(key(w.id)));
      if (cached) {
        try {
          const value = route.parse(JSON.parse(cached));
          if (value.taskId === w.taskId && value.generation === w.generation)
            return value;
        } catch {
          /* 손상된 캐시는 AWS 응답으로 교체한다. */
        }
      }
    }
    const state = await this.describe(t);
    if (state.state !== 'ready')
      fail('PREPARING', '작업 환경을 준비하고 있습니다.', 503);
    return state.route;
  }
  async stop(t: Task): Promise<void> {
    await this.cached((c) => c.del(key(t.attemptId)));
    if (t.taskId) {
      const state = await this.describe(t);
      if (state.state !== 'stopped') {
        await this.ecs.send(
          new StopTaskCommand({
            cluster: t.cluster,
            task: t.taskId,
            reason: 'Practice workspace closed',
          }),
        );
        await this.cached((c) => c.del(key(t.attemptId)));
      }
    }
  }
  private async cached<T>(
    fn: (c: ReturnType<typeof createClient>) => Promise<T>,
  ): Promise<T | undefined> {
    const c = this.cache;
    if (!c) return;
    try {
      if (!c.isOpen) await c.connect();
      if (c.isReady) return await fn(c);
    } catch {
      this.logger.warn('작업 환경 경로 캐시를 사용할 수 없습니다.');
    }
  }
}
