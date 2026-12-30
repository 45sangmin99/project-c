import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { createClient } from 'redis';
import { EcsRuntime } from './ecs-runtime.js';
import { PodRuntime } from './pod-runtime.js';
import { route, type Route, type RuntimeState } from './runtime-state.js';
import { WorkspaceConfig } from './workspace-config.js';
import { type Attempt, type Task, fail, required } from './workspace-policy.js';

const key = (id: string) => 'sphinx:workspace:' + id;
const cachedRoute = route.extend({ mac: z.string() });

@Injectable()
export class TaskRuntime implements OnApplicationShutdown {
  private readonly ecs?: EcsRuntime;
  private readonly pods?: PodRuntime;
  private readonly cache?: ReturnType<typeof createClient>;
  private readonly logger = new Logger(TaskRuntime.name);
  constructor(private readonly config: WorkspaceConfig) {
    if (config.runtime === 'kubernetes') {
      if (config.role === 'worker') this.pods = new PodRuntime(config);
    } else this.ecs = new EcsRuntime(config);
    if (config.enabled && config.redisUrl) {
      this.cache = createClient({
        url: config.redisUrl,
        disableOfflineQueue: true,
        commandsQueueMaxLength: 64,
        socket: { connectTimeout: 1200, reconnectStrategy: false },
      });
      this.cache.on('error', () =>
        this.logger.warn('Redis 연결 실패. 원본 배정을 확인합니다.'),
      );
    }
  }
  onApplicationShutdown(): void {
    this.ecs?.close();
    if (this.cache?.isOpen) this.cache.destroy();
  }

  private executor(t: Task) {
    if (Boolean(t.podSpec) !== (this.config.runtime === 'kubernetes'))
      fail('RUNTIME', '다른 실행 환경의 요청입니다.', 503);
    return required(this.pods ?? this.ecs);
  }
  async launch(t: Task) {
    await this.invalidate(t);
    return this.executor(t).launch(t);
  }
  async describe(t: Task): Promise<RuntimeState> {
    return this.executor(t).describe(t);
  }
  async findRequested(t: Task) {
    return this.executor(t).findRequested(t);
  }
  async stop(t: Task) {
    await this.invalidate(t);
    await this.executor(t).stop(t);
  }
  async invalidate(t: Task) {
    await this.cached((c) => c.del(key(t.attemptId)));
  }

  private mac(id: string, entry: Route) {
    return createHmac('sha256', this.config.signingKey)
      .update(
        JSON.stringify([
          'route',
          this.config.runtimeId,
          id,
          entry.generation,
          entry.taskId,
          entry.ip,
        ]),
      )
      .digest('base64url');
  }
  // 접속권을 소비할 때 확인한 현재 세대와 UID에 서명된 주소만 재사용한다.
  async resolve(
    w: Attempt,
    source: Task | (() => Promise<Task>),
    refresh = false,
    logout = false,
  ): Promise<Route> {
    if (
      !w.taskId ||
      (!logout && w.endedAt) ||
      w.runtime !== this.config.runtime ||
      (w.runtime === 'kubernetes' && w.runtimeId !== this.config.runtimeId)
    )
      fail('STALE', '작업 환경이 변경되었습니다. 다시 연결해 주세요.', 503);
    if (typeof source === 'function' && !refresh && !logout) {
      const cached = await this.cached((c) => c.get(key(w.id)));
      if (cached) {
        try {
          const { mac, ...value } = cachedRoute.parse(JSON.parse(cached));
          if (
            value.taskId === w.taskId &&
            value.generation === w.generation &&
            mac === this.mac(w.id, value)
          )
            return value;
        } catch {
          /* 손상된 캐시는 원본으로 교체한다. */
        }
      }
    }
    const t = typeof source === 'function' ? await source() : source;
    if (
      t.taskId !== w.taskId ||
      t.generation !== w.generation ||
      t.closedAt ||
      t.attemptId !== w.id
    )
      fail('STALE', '작업 환경이 변경되었습니다. 다시 연결해 주세요.', 503);
    if (w.runtime === 'kubernetes' && (!t.ready || !t.internalIp || !t.podSpec))
      fail('PREPARING', '작업 환경을 준비하고 있습니다.', 503);
    const state =
      w.runtime === 'kubernetes'
        ? {
            state: 'ready' as const,
            route: route.parse({
              ip: t.internalIp,
              taskId: w.taskId,
              generation: w.generation,
            }),
          }
        : await this.describe(t);
    if (state.state !== 'ready')
      fail('PREPARING', '작업 환경을 준비하고 있습니다.', 503);
    if (!logout) {
      const data = JSON.stringify({
        ...state.route,
        mac: this.mac(w.id, state.route),
      });
      await this.cached((c) => c.set(key(w.id), data, { EX: 60 }));
    }
    return state.route;
  }
  private async cached<T>(
    fn: (c: ReturnType<typeof createClient>) => Promise<T>,
  ): Promise<T | undefined> {
    const c = this.cache;
    if (!c) return;
    let timer: NodeJS.Timeout | undefined;
    try {
      const operation = async () => {
        if (!c.isOpen) await c.connect();
        if (c.isReady) return fn(c);
      };
      return await Promise.race([
        operation(),
        new Promise<undefined>((resolve) => {
          timer = setTimeout(() => resolve(undefined), 350);
        }),
      ]);
    } catch {
      this.logger.warn('작업 환경 경로 캐시를 사용할 수 없습니다.');
    } finally {
      clearTimeout(timer);
    }
  }
}
