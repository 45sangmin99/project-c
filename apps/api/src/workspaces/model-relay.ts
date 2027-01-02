import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { redactText } from '@project-c/contracts/observation';
import { readLimitedText } from '@project-c/contracts/raon';
import type { Response as HttpResponse } from 'express';
import { z } from 'zod';
import { fail } from './workspace-policy.js';

const PATHS = {
  'openai-completions': 'chat/completions',
  'openai-responses': 'responses',
  'anthropic-messages': 'messages',
} as const;
export const modelApi = z.enum([
  'openai-completions',
  'openai-responses',
  'anthropic-messages',
]);
const RAON_URL = 'https://raon-api.krafton.ai/v1';
/** 하위 에이전트 넷과 메인이 함께 요청할 수 있다. */
const MAX_CONCURRENT = 5;
/** 회원은 무응답 시간, 체험은 응답을 포함한 요청 전체 시간을 제한한다. */
const TIMEOUT_MS = 120_000;
const MAX_ERROR_LENGTH = 2000;

const gatewaySchema = z.object({
  AI_GATEWAY_URL: z.url({ protocol: /^https?$/ }),
  AI_GATEWAY_KEY: z.string().trim().min(1),
});
export interface GatewayConfig {
  /** /v1까지 포함한 주소 */
  readonly url: string;
  readonly key: string;
}
/** 라온은 서비스 계정의 학습 이용 거부를 확인한 환경에서만 쓴다. */
export function readRaonGateway(
  env: NodeJS.ProcessEnv = process.env,
): GatewayConfig | null {
  const key = env.RAON_API_KEY?.trim();
  const isAllowed = env.WORKSPACE_RAON_OPT_OUT_CONFIRMED === 'true';
  return key && isAllowed ? { url: RAON_URL, key } : null;
}

/** 게이트웨이 주소만 적고 키를 빠뜨린 설정은 라온으로 넘어가지 않는다. */
export function readGateway(
  env: NodeJS.ProcessEnv = process.env,
): GatewayConfig | null {
  if (!env.AI_GATEWAY_URL) return readRaonGateway(env);
  const parsed = gatewaySchema.safeParse(env);
  if (!parsed.success) return null;
  return {
    url: parsed.data.AI_GATEWAY_URL.replace(/\/+$/, ''),
    key: parsed.data.AI_GATEWAY_KEY,
  };
}

export const modelBody = z.looseObject({
  model: z.string(),
  stream: z.literal(true),
});
// Pi가 보내는 생성 옵션만 전달한다. 게이트웨이 주소나 인증 정보는 서버가 정한다.
const codingBody = z.object({
  model: z.string(),
  stream: z.literal(true),
  messages: z.array(z.unknown()).min(1),
  tools: z
    .array(
      z.object({
        type: z.literal('function'),
        function: z.record(z.string(), z.unknown()),
      }),
    )
    .optional(),
  tool_choice: z.unknown().optional(),
  stream_options: z.object({ include_usage: z.boolean() }).optional(),
  max_completion_tokens: z.int().positive().optional(),
  max_tokens: z.int().positive().optional(),
  parallel_tool_calls: z.boolean().optional(),
  reasoning_effort: z.string().optional(),
});
export function codingRequest(body: z.infer<typeof modelBody>) {
  const data = codingBody.safeParse(body);
  if (!data.success) fail('INPUT', '코딩 요청 형식을 확인해 주세요.', 400);
  const { max_tokens, max_completion_tokens, ...request } = data.data;
  return {
    ...request,
    max_completion_tokens: max_completion_tokens ?? max_tokens,
    store: false,
  };
}
export interface RelayBudget {
  readonly maxInputBytes: number;
  readonly maxOutputBytes: number;
}
interface ModelRequest {
  readonly attemptId: string;
  /** 응시를 시작할 때 정한 모델 */
  readonly model: string | null;
  readonly api: z.infer<typeof modelApi>;
  readonly path: string;
  readonly callId?: string;
  readonly body: z.infer<typeof modelBody>;
  readonly budget?: RelayBudget;
}

const active = new Map<string, number>();

/** 응시 컨테이너의 모델 요청에 키를 붙여 게이트웨이로 보내고 답을 그대로 흘려보낸다. */
export async function relayModel(
  request: ModelRequest,
  response: HttpResponse,
  gateway: GatewayConfig | null = readGateway(),
): Promise<void> {
  const { attemptId, body, budget } = request;
  if (!gateway) fail('MODEL', 'AI 게이트웨이 설정을 확인해 주세요.', 503);
  if (request.path !== PATHS[request.api] || body.model !== request.model)
    fail('MODEL', '응시를 시작할 때 정한 모델만 쓸 수 있습니다.', 403);
  const running = active.get(attemptId) ?? 0;
  if (running >= MAX_CONCURRENT)
    fail('BUSY', '동시에 보낼 수 있는 요청 수를 넘었습니다.', 429);
  const payload = JSON.stringify(body);
  if (budget && Buffer.byteLength(payload) > budget.maxInputBytes) {
    fail('INPUT', '체험용 AI 요청 크기를 초과했습니다.', 413);
  }
  active.set(attemptId, running + 1);
  const stopped = new AbortController();
  response.once('close', () => stopped.abort());
  const timer = setTimeout(() => stopped.abort(), TIMEOUT_MS);
  try {
    if (response.destroyed) return;
    const upstream = await fetch(gateway.url + '/' + request.path, {
      method: 'POST',
      redirect: 'error',
      signal: stopped.signal,
      headers: {
        'content-type': 'application/json',
        ...(request.api === 'anthropic-messages'
          ? { 'x-api-key': gateway.key, 'anthropic-version': '2023-06-01' }
          : { authorization: 'Bearer ' + gateway.key }),
        ...(request.callId ? { 'x-sphinx-call': request.callId } : {}),
      },
      body: payload,
    });
    if (!upstream.ok || !upstream.body) {
      // Pi는 오류 문구를 읽고 재시도할지, 대화를 줄일지 정한다. 키가 섞였을 때만 뺀다.
      const detail = budget
        ? await readLimitedText(upstream.body, budget.maxOutputBytes)
        : await upstream.text();
      const text = (detail ?? 'model error').replaceAll(gateway.key, '');
      response.status(upstream.ok ? 502 : upstream.status).json({
        error: {
          message: redactText(text.slice(0, MAX_ERROR_LENGTH)) ?? 'model error',
          type: 'upstream_error',
        },
      });
      return;
    }
    response.status(200);
    response.setHeader('content-type', 'text/event-stream');
    response.setHeader('x-accel-buffering', 'no');
    response.flushHeaders();
    const chunks = Readable.from(upstream.body);
    if (budget) {
      let bytes = 0;
      const limit = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          bytes += chunk.byteLength;
          if (bytes > budget.maxOutputBytes) {
            done(new Error('AI response too large'));
          } else {
            done(null, chunk);
          }
        },
      });
      await pipeline(chunks, limit, response, { signal: stopped.signal });
    } else {
      chunks.on('data', () => timer.refresh());
      await pipeline(chunks, response);
    }
  } catch (error) {
    // 응시자가 취소했거나 답을 보내던 중이면 상태를 바꿀 수 없다.
    if (response.headersSent || response.destroyed) response.destroy();
    else if (error instanceof TypeError || stopped.signal.aborted)
      response.status(502).json({
        error: { message: 'gateway connection failed', type: 'upstream_error' },
      });
    else throw error;
  } finally {
    clearTimeout(timer);
    const left = (active.get(attemptId) ?? 1) - 1;
    if (left > 0) active.set(attemptId, left);
    else active.delete(attemptId);
  }
}
