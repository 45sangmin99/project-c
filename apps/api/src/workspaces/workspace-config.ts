import { createPrivateKey } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  allowedModelsSchema,
  workspaceProblem,
  workspaceProvider,
} from '@project-c/contracts';
import { z } from 'zod';
import { readGateway } from './model-relay.js';
import { podPilot, podSettings } from './pod-spec.js';
import type { Task } from './workspace-policy.js';
import { fail } from './workspace-policy.js';

const problem = z.object({
  allowedModels: allowedModelsSchema.optional(),
  durationSeconds: z.int().positive().max(2147483647),
  submissionLimit: z
    .int()
    .positive()
    .max(1073741824)
    .default(100 * 1024 * 1024),
  // 운영자가 등록한 응시용 목록만 허용한다. 채점 버킷 키를 요청에서 받지 않는다.
  materialsKey: z.string().regex(/^practice-materials\/[a-zA-Z0-9_/-]+\.json$/),
});
const catalog = z.record(workspaceProblem, problem);
const launch = z.object({
  cluster: z.string().min(1),
  definition: z.string().regex(/:\d+$/),
  subnet: z.string().regex(/^subnet-[a-f0-9]+$/),
  securityGroup: z.string().regex(/^sg-[a-f0-9]+$/),
});
// 응시를 새로 만들 때만 고른다. 이미 시작한 응시는 저장된 설정으로 끝까지 진행한다.
function pilotFor(userId?: string) {
  if (!process.env.WORKSPACE_PILOT || !userId) return {};
  const { users, ...settings } = podPilot.parse(
    JSON.parse(process.env.WORKSPACE_PILOT),
  );
  return users.includes(userId) ? settings : {};
}
// 문제 버전에 지정된 모델만 새 실행 환경에 전달한다. 재개는 저장된 설정을 사용한다.
export function restrictModels(
  spec: z.infer<typeof podSettings>,
  allowed?: string[],
) {
  if (!allowed) return spec;
  const models = spec.pi?.models.filter((m) => allowed.includes(m.id));
  if (!spec.pi || !models?.length)
    fail('MODEL', '이 문제에서 허용한 코딩 모델을 현재 사용할 수 없어요.', 503);
  return { ...spec, provider: 'pi' as const, pi: { ...spec.pi, models } };
}

@Injectable()
export class WorkspaceConfig {
  readonly enabled = process.env.WORKSPACES_ENABLED === 'true';
  // WEB_ORIGIN은 컨테이너 간 로그인 검증에 쓰는 내부 주소일 수 있다.
  readonly origin = new URL(
    process.env.WORKSPACE_WEB_ORIGIN ??
      process.env.WEB_ORIGIN ??
      'http://127.0.0.1:3000',
  ).origin;
  /**
   * 응시자가 켠 서버를 보여 줄 주소. `https://{id}.example.com`처럼 적는다.
   * 응시자의 코드가 실행되므로 풀이 화면과 등록 도메인이 달라야 한다. 없으면 웹 화면 미리보기를 끈다.
   */
  readonly previewOrigin = process.env.WORKSPACE_PREVIEW_ORIGIN;
  readonly runtime = z
    .enum(['kubernetes', 'ecs'])
    .parse(process.env.WORKSPACE_RUNTIME ?? 'ecs');
  readonly runtimeId = z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/)
    .parse(process.env.WORKSPACE_RUNTIME_ID ?? 'local');
  readonly role = z
    .enum(['worker', 'relay', 'api', 'combined'])
    .parse(
      process.env.WORKSPACE_ROLE ??
        (this.runtime === 'kubernetes' ? 'api' : 'combined'),
    );
  readonly production =
    z
      .enum(['dev', 'prod'])
      .parse(process.env.WORKSPACE_ENVIRONMENT ?? 'dev') === 'prod';
  readonly maxWaiting =
    this.runtime === 'kubernetes' ? (this.production ? 50 : 5) : 0;
  readonly maxActive =
    this.runtime === 'kubernetes'
      ? this.production
        ? 100
        : 10
      : z.coerce
          .number()
          .int()
          .positive()
          .optional()
          .parse(process.env.WORKSPACE_MAX_ACTIVE);
  readonly redisUrl = process.env.WORKSPACE_REDIS_URL;
  readonly bucket = process.env.WORKSPACE_PRIVATE_BUCKET ?? '';
  readonly signingKey =
    process.env.WORKSPACE_SIGNING_KEY?.replaceAll('\\n', '\n') ?? '';
  readonly port = 8787;
  readonly internalOrigin = process.env.WORKSPACE_INTERNAL_ORIGIN ?? '';
  readonly internalCA =
    process.env.WORKSPACE_INTERNAL_CA?.replaceAll('\\n', '\n') ?? '';
  readonly region = process.env.AWS_REGION ?? 'ap-northeast-2';

  ensureEnabled(): void {
    if (!this.enabled || !this.signingKey || !this.bucket) {
      fail('DISABLED', '개인 연습 환경 설정이 필요합니다.', 503);
    }
  }
  settings(
    previous?: Task,
    selected?: string | null,
    userId?: string,
    allowedModels?: string[],
  ): z.infer<typeof launch> | { podSpec: z.infer<typeof podSettings> } {
    this.ensureEnabled();
    try {
      if (
        !this.signingKey.startsWith('-----BEGIN PRIVATE KEY-----') ||
        createPrivateKey(this.signingKey).asymmetricKeyDetails?.namedCurve !==
          'prime256v1'
      ) {
        throw new Error('Invalid key');
      }
    } catch {
      fail('CONFIG', '중계 서버의 ES256 서명 키가 올바르지 않습니다.', 503);
    }
    if (this.runtime === 'kubernetes') {
      if (this.role === 'combined')
        fail('CONFIG', 'Kubernetes에서는 프로세스를 분리해야 합니다.', 503);
      const spec = podSettings.parse(
        previous
          ? previous.podSpec
          : {
              ...JSON.parse(process.env.WORKSPACE_POD_SPEC ?? '{}'),
              ...pilotFor(userId),
            },
      );
      if (!previous && spec.pi && process.env.WORKSPACE_PI_MODELS) {
        const ids = allowedModelsSchema.parse(
          process.env.WORKSPACE_PI_MODELS.split(',').map((s) => s.trim()),
        );
        const configured = new Map(spec.pi.models.map((m) => [m.id, m]));
        spec.pi.models = ids.map(
          (id) => configured.get(id) ?? { id, input: ['text'] },
        );
      }
      if (spec.provider === 'choice' && selected)
        spec.provider = workspaceProvider.parse(selected);
      if (
        this.role === 'api' &&
        (spec.provider === 'raon' || spec.provider === 'choice') &&
        !process.env.RAON_API_KEY?.trim()
      )
        fail('CONFIG', '라온 연결 설정이 필요합니다.', 503);
      if (spec.provider === 'pi' && !spec.pi)
        fail('CONFIG', 'Pi 모델 설정이 필요합니다.', 503);
      if (this.role === 'api' && spec.pi && !readGateway())
        fail('CONFIG', 'AI 게이트웨이 연결 설정이 필요합니다.', 503);
      return { podSpec: previous ? spec : restrictModels(spec, allowedModels) };
    }
    const parsed = launch.safeParse({
      cluster: process.env.WORKSPACE_CLUSTER,
      definition: process.env.WORKSPACE_DEFINITION,
      subnet: process.env.WORKSPACE_PUBLIC_SUBNET,
      securityGroup: process.env.WORKSPACE_TASK_SG,
    });
    if (!parsed.success) fail('CONFIG', '실행 환경 설정을 확인해 주세요.', 503);
    return parsed.data;
  }
  problem(id: string): z.infer<typeof problem> {
    this.ensureEnabled();
    const items = catalog.parse(
      JSON.parse(process.env.WORKSPACE_PROBLEMS ?? '{}'),
    );
    if (!Object.hasOwn(items, id))
      fail('NOT_AVAILABLE', '개인 연습에 등록된 문제만 열 수 있습니다.', 403);
    return items[id];
  }
}
