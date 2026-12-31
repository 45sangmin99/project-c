import type { AssistantReply, AssistantRequest } from '@project-c/contracts';

/** 서버가 한 번에 받는 대화 수와 말의 길이 */
const MAX_MESSAGES = 9;
const MAX_TEXT_LENGTH = 1000;
export const MAX_INPUT_LENGTH = 8000;

export type Turn =
  | {
      readonly role: 'user';
      readonly text: string;
      /** 붙여넣은 공고. 길어서 화면에는 글자 수만 보여 준다. */
      readonly posting?: string | undefined;
      /** 이 말을 듣고 정한 준비 목표 */
      readonly goal?: string | undefined;
    }
  | {
      readonly role: 'assistant';
      readonly text: string;
      readonly reply: AssistantReply;
    };

/** 서버에 묻지 않고 화면이 만든 답 */
export function createReplyTurn(
  text: string,
  parts: Partial<AssistantReply> = {},
): Turn {
  return {
    role: 'assistant',
    text,
    reply: {
      text,
      page: null,
      start: null,
      results: [],
      jobs: [],
      problems: [],
      followUps: [],
      ...parts,
    },
  };
}

/** 사용자가 말한 적이 있는지. 먼저 건넨 말만 있으면 아직 대화가 아니다. */
export function hasQuestion(turns: readonly Turn[]): boolean {
  return turns.some(({ role }) => role === 'user');
}

/** 아직 사용자가 말하지 않았으면 먼저 건네는 말을 바꾼다. */
export function replaceOpening(
  turns: readonly Turn[],
  opening: Turn,
): readonly Turn[] {
  return hasQuestion(turns) ? turns : [opening];
}

/** 긴 글은 붙여넣은 채용 공고로 본다. */
export function createUserTurn(input: string): Turn {
  const text = input.trim();
  return text.length > MAX_TEXT_LENGTH
    ? {
        role: 'user',
        text: '이 공고에 맞는 문제를 찾아 줘',
        posting: text.slice(0, MAX_INPUT_LENGTH),
      }
    : { role: 'user', text };
}

export function toRequest(turns: readonly Turn[]): AssistantRequest {
  const last = turns.at(-1);
  return {
    messages: turns.slice(-MAX_MESSAGES).map((turn) =>
      turn.role === 'user'
        ? { role: 'user', text: turn.text }
        : {
            role: 'assistant',
            text: turn.text,
            // 방금 보여 준 문제를 "그거"라고 말해도 알아듣게 한다.
            problemIds: [
              ...turn.reply.problems.map(({ id }) => id),
              ...turn.reply.results.map(({ problemId }) => problemId),
              ...(turn.reply.start ? [turn.reply.start.problemId] : []),
            ],
            jobUrls: turn.reply.jobs.map(({ url }) => url),
          },
    ),
    ...(last?.role === 'user' && last.posting && { posting: last.posting }),
  };
}
