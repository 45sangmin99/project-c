import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { redactText } from '@project-c/contracts/observation';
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
/** 이 시간 동안 한 글자도 오지 않으면 끊는다. */
const IDLE_MS = 120_000;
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
/**
 * AI 게이트웨이를 만들기 전에는 라온을 바로 부른다. 주소만 적고 키를 빠뜨린 설정은 라온으로 넘어가지 않는다.
 * 라온은 서비스 계정의 학습 이용 거부를 확인한 환경에서만 쓴다.
 */
export function readGateway(
  env: NodeJS.ProcessEnv = process.env,
): GatewayConfig | null {
  if (!env.AI_GATEWAY_URL) {
    const key = env.RAON_API_KEY?.trim();
    const isAllowed = env.WORKSPACE_RAON_OPT_OUT_CONFIRMED === 'true';
    return key && isAllowed ? { url: RAON_URL, key } : null;
  }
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
interface ModelRequest {
  readonly attemptId: string;
  /** 응시를 시작할 때 정한 모델 */
  readonly model: string | null;
  readonly api: z.infer<typeof modelApi>;
  readonly path: string;
  readonly callId?: string;
  readonly body: z.infer<typeof modelBody>;
}

const active = new Map<string, number>();

/** 응시 컨테이너의 모델 요청에 키를 붙여 게이트웨이로 보내고 답을 그대로 흘려보낸다. */
export async function relayModel(
  request: ModelRequest,
  response: HttpResponse,
  gateway: GatewayConfig | null = readGateway(),
): Promise<void> {
  const { attemptId, body } = request;
  if (!gateway) fail('MODEL', 'AI 게이트웨이 설정을 확인해 주세요.', 503);
  if (request.path !== PATHS[request.api] || body.model !== request.model)
    fail('MODEL', '응시를 시작할 때 정한 모델만 쓸 수 있습니다.', 403);
  const running = active.get(attemptId) ?? 0;
  if (running >= MAX_CONCURRENT)
    fail('BUSY', '동시에 보낼 수 있는 요청 수를 넘었습니다.', 429);
  active.set(attemptId, running + 1);
  const stopped = new AbortController();
  response.once('close', () => stopped.abort());
  let timer = setTimeout(() => stopped.abort(), IDLE_MS);
  try {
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
      body: JSON.stringify(body),
    });
    if (!upstream.ok || !upstream.body) {
      // Pi는 오류 문구를 읽고 재시도할지, 대화를 줄일지 정한다. 키가 섞였을 때만 뺀다.
      const text = (await upstream.text()).replaceAll(gateway.key, '');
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
    chunks.on('data', () => {
      clearTimeout(timer);
      timer = setTimeout(() => stopped.abort(), IDLE_MS);
    });
    await pipeline(chunks, response);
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
