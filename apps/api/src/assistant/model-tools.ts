import { RAON_MODEL, readLimitedText } from '@project-c/contracts/raon';
import { z } from 'zod';

const MAX_REPLY_BYTES = 128 * 1024;
const MAX_REPLY_TOKENS = 1500;
/** 한 번에 실행할 도구 수. 나머지는 버린다. */
const MAX_CALLS = 8;

const RAON: Omit<ModelConfig, 'key'> = {
  url: 'https://raon-api.krafton.ai/v1/chat/completions',
  model: RAON_MODEL,
  options: { temperature: 0, reasoning_effort: 'none' },
};

/** OpenAI의 채팅 형식과 도구 호출을 지원하는 모델 하나 */
export interface ModelConfig {
  readonly url: string;
  readonly key: string;
  readonly model: string;
  /** 모델마다 받는 값이 달라 따로 두는 요청 옵션 */
  readonly options: Readonly<Record<string, unknown>>;
}

const customModelSchema = z.object({
  ASSISTANT_AI_URL: z.url({ protocol: /^https?$/ }),
  ASSISTANT_AI_KEY: z.string().trim().min(1),
  ASSISTANT_AI_MODEL: z.string().trim().min(1),
  ASSISTANT_AI_OPTIONS: z
    .string()
    .optional()
    .transform((text): unknown => JSON.parse(text || '{}'))
    .pipe(z.record(z.string(), z.unknown())),
});

/**
 * ASSISTANT_AI_URL이 없으면 Raon을 쓴다. 쓸 수 있는 키가 없으면 null이다.
 * 다른 회사에 Raon 키를 보내지 않도록, 주소를 바꾸면 키와 모델도 함께 받는다.
 */
export function readModelConfig(
  env: NodeJS.ProcessEnv = process.env,
): ModelConfig | null {
  if (!env.ASSISTANT_AI_URL) {
    const key = env.RAON_API_KEY?.trim();
    return key ? { ...RAON, key } : null;
  }
  const custom = customModelSchema.parse(env);
  return {
    url: custom.ASSISTANT_AI_URL,
    key: custom.ASSISTANT_AI_KEY,
    model: custom.ASSISTANT_AI_MODEL,
    options: custom.ASSISTANT_AI_OPTIONS,
  };
}

const toolCallSchema = z.object({
  id: z.string().min(1).max(256),
  type: z.literal('function'),
  function: z.object({
    name: z.string().min(1).max(128),
    arguments: z.string().max(16_384),
  }),
});
/** 모델이 쓴 글에 도구 이름이나 코드가 섞이면 그대로 보여 주지 않는다. */
export function isPlainText(text: string): boolean {
  return !/[a-z]+_[a-z]+|[{}<>]/.test(text);
}

export type ToolCall = z.infer<typeof toolCallSchema>;

const replySchema = z.object({
  choices: z.tuple([
    z.object({
      message: z.object({
        tool_calls: z.array(toolCallSchema).min(1),
      }),
    }),
  ]),
});

export type ChatMessage =
  | {
      readonly role: 'system' | 'user' | 'assistant';
      readonly content: string;
    }
  | {
      readonly role: 'assistant';
      readonly content: null;
      readonly tool_calls: readonly ToolCall[];
    }
  | {
      readonly role: 'tool';
      readonly tool_call_id: string;
      readonly content: string;
    };

export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
}

/**
 * 글자 수 제한은 모델에 보내지 않고 서버가 받은 뒤에 검사한다.
 * Raon은 형식에 제한이 있으면 답의 중앙값이 0.6초에서 3.6초로 느려졌다(2026-12-31).
 */
export function define(
  name: string,
  description: string,
  schema: z.ZodType,
): ToolDefinition {
  const { $schema: _, ...parameters } = z.toJSONSchema(schema, {
    override: ({ jsonSchema }) => {
      delete jsonSchema.minLength;
      delete jsonSchema.maxLength;
    },
  });
  return { name, description, parameters };
}

export type ChooseTools = (
  messages: readonly ChatMessage[],
  tools: readonly ToolDefinition[],
) => Promise<readonly ToolCall[]>;

/** 다음에 부를 도구를 모델에게 고르게 한다. 도구 이름과 인자는 부르는 쪽에서 검증한다. */
export function createToolChooser(
  { url, key, model, options }: ModelConfig,
  signal: AbortSignal,
): ChooseTools {
  return async (messages, tools) => {
    const response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        ...options,
        model,
        stream: false,
        max_completion_tokens: MAX_REPLY_TOKENS,
        messages,
        tools: tools.map((tool) => ({ type: 'function', function: tool })),
        tool_choice: 'required',
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`모델이 ${response.status}로 응답했습니다.`);
    }
    const body = await readLimitedText(response.body, MAX_REPLY_BYTES);
    if (!body || body.includes(key)) {
      throw new Error('모델의 응답을 확인할 수 없습니다.');
    }
    return replySchema
      .parse(JSON.parse(body))
      .choices[0].message.tool_calls.slice(0, MAX_CALLS);
  };
}
