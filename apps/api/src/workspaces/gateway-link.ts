import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { workspaceProvider, hasWorkspaceEvidence } from '@project-c/contracts';
import { importPKCS8, SignJWT } from 'jose';
import WebSocket from 'ws';
import { z } from 'zod';
import { TaskRuntime } from './task-runtime.js';
import { WorkspaceConfig } from './workspace-config.js';
import { type Attempt, fail, required } from './workspace-policy.js';
import { WorkspaceStore } from './workspace-store.js';
import { cliEvidenceProviders } from './workspace-evidence.js';

const response = z.object({
  type: z.literal('control.result'),
  ok: z.boolean(),
  code: z.string().optional(),
  data: z.unknown(),
});
export const checkResult = z.object({
  provider: workspaceProvider.optional(),
  suspendedAt: z.number().optional(),
  loginReady: z.boolean(),
  busy: z.boolean(),
  supportsTrial: z.boolean().optional(),
  aiBusy: z.boolean().optional(),
  aiProgressAt: z.int().nonnegative().optional(),
  aiCompletedAt: z.int().nonnegative().optional(),
  warnings: z.array(z.string()),
  bytes: z.int().nonnegative(),
  connected: z.boolean(),
  models: z.array(z.string()),
  collector: z.boolean(),
  duplicateAt: z.number().optional(),
});
const empty = z.object({});
export type CheckResult = z.infer<typeof checkResult>;
type Operation =
  | 'probe'
  | 'check'
  | 'select'
  | 'start'
  | 'pause'
  | 'resume'
  | 'freeze'
  | 'save'
  | 'flush'
  | 'logout'
  | 'restore'
  | 'restart-collector'
  | 'reopen';

@Injectable()
export class GatewayLink {
  constructor(
    private readonly store: WorkspaceStore,
    private readonly runtime: TaskRuntime,
    private readonly config: WorkspaceConfig,
  ) {}

  /** 작업 공간의 주소와 30초 동안 한 번만 쓸 수 있는 접속권 */
  async access(
    a: Attempt,
    kind: 'control' | 'browser' | 'preview',
    fresh = false,
    logout = false,
  ): Promise<{ readonly host: string; readonly token: string }> {
    const route = await this.runtime.resolve(
      a,
      () => this.store.task(a),
      fresh,
      kind === 'control' && logout,
    );
    const key = await importPKCS8(this.config.signingKey, 'ES256');
    const token = await new SignJWT({
      attemptId: a.id,
      taskId: required(a.taskId),
      kind,
    })
      .setProtectedHeader({ alg: 'ES256' })
      .setAudience('sphinx-workspace')
      .setIssuer('sphinx-relay')
      .setIssuedAt()
      .setJti(randomUUID())
      .setExpirationTime('30s')
      .sign(key);
    return { host: route.ip, token };
  }

  async connect(
    a: Attempt,
    kind: 'control' | 'browser',
    fresh = false,
    logout = false,
  ): Promise<WebSocket> {
    const { host, token } = await this.access(a, kind, fresh, logout);
    const socket = new WebSocket(
      'ws://' + host + ':' + this.config.port + '/gateway',
      {
        headers: { authorization: 'Bearer ' + token },
        handshakeTimeout: 3500,
        perMessageDeflate: false,
        maxPayload: 16 * 1024 * 1024,
      },
    );
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('open', resolve);
        socket.on('error', () =>
          reject(new Error('Gateway connection failed')),
        );
      });
      return socket;
    } catch {
      socket.terminate();
      if (!fresh) return this.connect(a, kind, true, logout);
      fail('GATEWAY', '작업 환경에 연결하지 못했습니다.', 503);
    }
  }

  async call<T>(
    a: Attempt,
    action: Operation,
    schema: z.ZodType<T>,
    args: Record<string, unknown> = {},
    timeout = 12000,
  ): Promise<T> {
    const socket = await this.connect(a, 'control', false, action === 'logout');
    try {
      const raw = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Control timeout')),
          timeout,
        );
        socket.once('close', () => {
          clearTimeout(timer);
          reject(new Error('Control disconnected'));
        });
        socket.once('message', (packet) => {
          clearTimeout(timer);
          resolve(packet.toString());
        });
        socket.send(
          JSON.stringify({
            action,
            args,
            ...(action === 'probe'
              ? {
                  collector: {
                    ...(a.runtime === 'kubernetes'
                      ? {}
                      : { token: this.store.collectorToken(a) }),
                    sequence: a.lastSequence,
                    evidenceEnabled: hasWorkspaceEvidence(a.consentVersion),
                    cliEvidenceProviders: cliEvidenceProviders(a),
                    generation: a.generation,
                    provider: a.provider,
                    trial: !!a.guestId,
                    batchNumber: a.lastBatch,
                    limit: a.submissionLimit,
                  },
                }
              : {}),
          }),
        );
      });
      const answer = response.parse(JSON.parse(raw));
      if (!answer.ok) {
        if (answer.code === 'LOGIN_REQUIRED')
          fail('LOGIN_REQUIRED', 'AI 연결을 확인해 주세요.');
        if (answer.code === 'MODEL')
          fail('MODEL', '선택한 도구를 열 수 없습니다.');
        if (answer.code === 'BUSY')
          fail('BUSY', 'AI가 작업 중입니다. 중단하려면 확인해 주세요.');
        if (answer.code === 'OVERSIZE')
          fail('OVERSIZE', '제출 파일 용량을 줄여 주세요.', 413);
        if (answer.code === 'README')
          fail('README', 'README의 빌드, 실행, 패키지 안내를 확인해 주세요.');
        fail('GATEWAY', '작업 환경이 준비되지 않았습니다.', 503);
      }
      return schema.parse(answer.data);
    } finally {
      socket.close();
    }
  }

  check(
    a: Attempt,
    action: 'probe' | 'check' = 'check',
    renew = false,
  ): Promise<CheckResult> {
    return this.call(a, action, checkResult, { renew });
  }
  async command(
    a: Attempt,
    action: Operation,
    args: Record<string, unknown> = {},
    timeout = 15000,
  ): Promise<void> {
    await this.call(a, action, empty, args, timeout);
  }
}
