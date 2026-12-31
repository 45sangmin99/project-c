import {
  type AssistantReply,
  assistantReplySchema,
  type AssistantRequest,
  type Coach,
  coachReplySchema,
  type GreetingReply,
  greetingReplySchema,
  type GreetingRequest,
  practiceActivitySchema,
} from '@project-c/contracts';

const URL_PATH = '/api/practice-assistant';

/** 화면에 그대로 보여 줄 수 있는 실패 */
export class AssistantFailure extends Error {
  constructor(
    message: string,
    readonly needsLogin = false,
  ) {
    super(message);
  }
}

function explain(status: number): AssistantFailure {
  switch (status) {
    case 401:
      return new AssistantFailure('로그인하면 물어볼 수 있어요.', true);
    case 429:
      return new AssistantFailure('질문이 많아요. 잠시 후 다시 물어봐 주세요.');
    case 503:
      return new AssistantFailure('지금은 도우미를 쓸 수 없어요.');
    case 504:
      return new AssistantFailure(
        '답변이 늦어져 멈췄어요. 다시 물어봐 주세요.',
      );
    default:
      return new AssistantFailure('답변을 받지 못했어요. 다시 물어봐 주세요.');
  }
}

export async function askAssistant(
  request: AssistantRequest,
  signal: AbortSignal,
): Promise<AssistantReply> {
  const response = await fetch(URL_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) {
    throw explain(response.status);
  }
  return assistantReplySchema.parse(await response.json());
}

export async function fetchActivity(signal: AbortSignal) {
  const response = await fetch(`${URL_PATH}/activity`, { signal });
  if (!response.ok) throw explain(response.status);
  return practiceActivitySchema.parse(await response.json());
}

export async function fetchCoach(signal: AbortSignal): Promise<Coach | null> {
  const response = await fetch(`${URL_PATH}/coach`, { method: 'POST', signal });
  if (!response.ok) {
    throw explain(response.status);
  }
  return coachReplySchema.parse(await response.json()).coach;
}

export async function fetchGreeting(
  request: GreetingRequest,
  signal: AbortSignal,
): Promise<GreetingReply> {
  const response = await fetch(`${URL_PATH}/greeting`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) {
    throw explain(response.status);
  }
  return greetingReplySchema.parse(await response.json());
}
