import { RAON_MODEL } from '@project-c/contracts/raon';
import { z } from 'zod';
import {
  type GatewayConfig,
  type modelBody,
  type RelayBudget,
  readRaonGateway,
  readGateway,
} from './model-relay.js';
import { type PodSettings, podSettings } from './pod-spec.js';
import type { WorkspaceConfig } from './workspace-config.js';
import { type Attempt, fail } from './workspace-policy.js';

const MAX_INPUT_BYTES = 256 * 1024;
const MAX_OUTPUT_TOKENS = 4096;
// 검증한 이미지 조합을 고정한다. 회원용 이미지나 시범 계정 설정을 따라 바뀌지 않는다.
const image = podSettings.shape.runner.shape.image;
const verifiedRuntime = z.strictObject({
  isolated: z.literal(true),
  runner: image,
  gateway: image,
  sidecar: image,
});

export function trialSettings(config: WorkspaceConfig): {
  podSpec: PodSettings;
} {
  let runtime: unknown;
  try {
    runtime = JSON.parse(process.env.GUEST_TRIAL_VERIFIED_RUNTIME ?? 'null');
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    fail('CONFIG', '체험 실행 환경 설정이 올바르지 않습니다.', 503);
  }
  const verified = verifiedRuntime.safeParse(runtime);
  if (!verified.success || !readRaonGateway()) {
    fail('CONFIG', '검증된 체험 실행 환경과 라온 설정이 필요합니다.', 503);
  }
  const settings = config.settings();
  if (!('podSpec' in settings)) {
    fail('CONFIG', '체험은 Kubernetes에서만 시작할 수 있습니다.', 503);
  }
  const base = settings.podSpec;
  const ids =
    base.pi?.api === 'openai-completions'
      ? base.pi.models.map((m) => m.id)
      : [RAON_MODEL];
  return {
    podSpec: {
      namespace: base.namespace,
      trial: true,
      runner: { ...base.runner, image: verified.data.runner },
      gateway: { ...base.gateway, image: verified.data.gateway },
      sidecar: { ...base.sidecar, image: verified.data.sidecar },
      provider: 'pi',
      pi: {
        api: 'openai-completions',
        approval: 'ask',
        models: ids.map((id) => ({
          id,
          input: ['text'],
          maxTokens: MAX_OUTPUT_TOKENS,
          contextWindow: 32768,
        })),
      },
    },
  };
}

// 터미널에서도 중계 주소를 직접 호출할 수 있다. Pi의 텍스트와 함수 도구만
// 전달하고 외부 자료 참조, 복수 답변, 토큰 상한 등 호출자가 정한 옵션은 받지 않는다.
const textPart = z.object({ type: z.literal('text'), text: z.string() });
const toolCall = z.object({
  id: z.string(),
  type: z.literal('function'),
  function: z.object({ name: z.string(), arguments: z.string() }),
});
const message = z.object({
  role: z.enum(['system', 'developer', 'user', 'assistant', 'tool']),
  content: z.union([z.string(), z.array(textPart)]).nullish(),
  tool_call_id: z.string().optional(),
  tool_calls: z.array(toolCall).optional(),
});
const tool = z.object({
  type: z.literal('function'),
  function: z.object({
    name: z.string(),
    description: z.string().optional(),
    parameters: z.record(z.string(), z.unknown()).optional(),
    strict: z.boolean().optional(),
  }),
});
const trialInput = z.object({
  messages: z.array(message).min(1),
  tools: z.array(tool).optional(),
  stream_options: z.object({ include_usage: z.boolean() }).optional(),
});

export function trialCall(
  a: Attempt,
  settings: PodSettings,
  body: z.infer<typeof modelBody>,
): {
  gateway: GatewayConfig;
  body: z.infer<typeof modelBody>;
  budget: RelayBudget;
} {
  if (
    !a.guestId ||
    !settings.trial ||
    a.provider !== 'pi' ||
    !a.model ||
    settings.provider !== 'pi' ||
    settings.pi?.api !== 'openai-completions' ||
    settings.pi.approval !== 'ask' ||
    !settings.pi.models.some((m) => m.id === a.model) ||
    body.model !== a.model
  ) {
    fail('MODEL', '체험 시작 시 고른 모델만 사용할 수 있습니다.', 403);
  }
  const gateway = a.model === RAON_MODEL ? readRaonGateway() : readGateway();
  if (!gateway) fail('MODEL', '코딩 모델 설정을 확인해 주세요.', 503);
  // 중계 서버의 공통 본문 한도는 이미지 전송도 허용한다. 큰 배열은 항목별 검증 전에 거절한다.
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_INPUT_BYTES) {
    fail('INPUT', '체험용 AI 요청 크기를 초과했습니다.', 413);
  }
  const input = trialInput.safeParse(body);
  if (!input.success) fail('INPUT', '체험용 AI 요청 형식이 아닙니다.', 400);
  return {
    gateway,
    body: {
      ...input.data,
      model: a.model,
      stream: true,
      max_completion_tokens: MAX_OUTPUT_TOKENS,
      ...(a.model === RAON_MODEL ? { reasoning_effort: 'none' } : {}),
    },
    budget: {
      maxInputBytes: MAX_INPUT_BYTES,
      maxOutputBytes: 2 * 1024 * 1024,
    },
  };
}
