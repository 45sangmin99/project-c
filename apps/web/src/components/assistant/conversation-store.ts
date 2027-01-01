import {
  assistantReplySchema,
  type AssistantReply,
  type AssistantRequest,
} from '@project-c/contracts';
import { z } from 'zod';
import {
  readStored,
  removeStored,
  writeStored,
} from '../proctoring/stored-json';
import { askAssistant, AssistantFailure } from './api';
import {
  createUserTurn,
  hasQuestion,
  replaceOpening,
  toRequest,
  type Turn,
} from './conversation';

const STORAGE_KEY = 'sphinx:assistant';
const koreanDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
});

const storedSchema = z.object({
  owner: z.string(),
  day: z.string(),
  turns: z.array(
    z.discriminatedUnion('role', [
      z.object({
        role: z.literal('user'),
        text: z.string(),
        posting: z.string().optional(),
        goal: z.string().optional(),
      }),
      z.object({
        role: z.literal('assistant'),
        text: z.string(),
        reply: assistantReplySchema,
      }),
    ]),
  ),
});

interface Conversation {
  /** 대화한 회원. 아직 확인하지 않았으면 undefined, 로그인하지 않았으면 null이다. */
  readonly owner: string | null | undefined;
  /** 대화한 한국 날짜. 날이 바뀌면 새로 시작한다. */
  readonly day: string;
  readonly turns: readonly Turn[];
  readonly input: string;
  readonly failure: AssistantFailure | null;
  readonly isAsking: boolean;
  /** 이미 보여 준 말의 수. 이 뒤에 온 말만 떠오르게 한다. */
  readonly settled: number;
}

const EMPTY: Conversation = {
  owner: undefined,
  day: '',
  turns: [],
  input: '',
  failure: null,
  isAsking: false,
  settled: 0,
};

// 화면을 옮겨도 대화와 기다리던 답이 남도록 컴포넌트 밖에 둔다.
let conversation = EMPTY;
let request: AbortController | null = null;
const listeners = new Set<() => void>();

function update(change: Partial<Conversation>): void {
  conversation = {
    ...conversation,
    day: koreanDate.format(new Date()),
    ...change,
  };
  for (const listener of listeners) {
    listener();
  }
}

/** 새로 고쳐도 이어지게 이 탭에만 둔다. 서버에는 저장하지 않는다. */
function save(): void {
  const { owner, day, turns } = conversation;
  if (owner && hasQuestion(turns)) {
    writeStored('sessionStorage', STORAGE_KEY, { owner, day, turns });
  }
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getConversation = (): Conversation => conversation;
export const getServerConversation = (): Conversation => EMPTY;

/** 이 회원이 오늘 나눈 대화를 잇는다. 다른 회원이나 어제의 대화는 지운다. */
export function openConversation(owner: string | null): void {
  const today = koreanDate.format(new Date());
  if (conversation.owner === owner) {
    if (conversation.day !== today && !conversation.isAsking) {
      resetConversation();
    }
    return;
  }
  if (conversation.owner === undefined && hasQuestion(conversation.turns)) {
    // 회원을 확인하기 전에 물어본 말도 이어 간다.
    update({ owner });
    save();
    return;
  }
  request?.abort();
  const stored = readStored('sessionStorage', STORAGE_KEY, storedSchema);
  if (stored?.owner !== owner || stored.day !== today) {
    removeStored('sessionStorage', STORAGE_KEY);
    update({ ...EMPTY, owner, day: today });
    return;
  }
  const last = stored.turns.at(-1);
  update(
    last?.role === 'user'
      ? {
          ...EMPTY,
          owner,
          day: today,
          // 답을 받기 전에 새로 고쳤으면 다시 보낼 수 있게 입력칸에 돌려놓는다.
          turns: stored.turns.slice(0, -1),
          settled: stored.turns.length - 1,
          input: last.posting ?? last.text,
        }
      : {
          ...EMPTY,
          owner,
          day: today,
          turns: stored.turns,
          settled: stored.turns.length,
        },
  );
}

/** 대화를 지우고 처음부터 시작한다. */
export function resetConversation(): void {
  request?.abort();
  removeStored('sessionStorage', STORAGE_KEY);
  update({
    turns: [],
    input: '',
    failure: null,
    isAsking: false,
    settled: 0,
  });
}

/** 화면을 새로 열 때 지난 대화는 움직이지 않고 그대로 보이게 한다. */
export function settleTurns(): void {
  if (conversation.settled !== conversation.turns.length) {
    update({ settled: conversation.turns.length });
  }
}

export function setInput(input: string): void {
  update({ input });
}

/** 도우미가 먼저 건네는 말. 대화의 첫 줄이라 "그거 시작해줘"도 알아듣는다. */
export function setOpening(opening: Turn): void {
  update({ turns: replaceOpening(conversation.turns, opening) });
}

/** 버튼처럼 답이 정해진 말은 서버에 묻지 않는다. */
export function answerLocally(text: string, reply: Turn): void {
  update({ turns: [...conversation.turns, createUserTurn(text), reply] });
  save();
}

/** 이 말을 듣고 정한 준비 목표를 함께 보여 준다. */
export function noteGoal(text: string, goal: string): void {
  const index = conversation.turns.findLastIndex(
    (turn) => turn.role === 'user' && turn.text === text,
  );
  update({
    turns: conversation.turns.map((turn, at) =>
      at === index && turn.role === 'user' ? { ...turn, goal } : turn,
    ),
  });
  save();
}

/** 물어보고 답을 대화에 더한다. 답을 받지 못했으면 null을 돌려준다. */
export async function askConversation(
  text: string,
  goal?: AssistantRequest['goal'],
): Promise<AssistantReply | null> {
  if (conversation.isAsking || text.trim() === '') {
    return null;
  }
  const asked = [...conversation.turns, createUserTurn(text)];
  const current = new AbortController();
  request = current;
  update({ turns: asked, input: '', failure: null, isAsking: true });
  save();
  try {
    const reply = await askAssistant(
      { ...toRequest(asked), goal },
      current.signal,
    );
    if (current.signal.aborted) {
      return null;
    }
    update({
      turns: [
        ...conversation.turns,
        { role: 'assistant', text: reply.text, reply },
      ],
      isAsking: false,
    });
    save();
    return reply;
  } catch (error) {
    if (current.signal.aborted) {
      return null;
    }
    // 다시 보낼 수 있도록 물어본 말을 입력칸에 돌려놓는다.
    const turns = conversation.turns.slice(0, -1);
    update({
      turns,
      input: text,
      failure:
        error instanceof AssistantFailure
          ? error
          : new AssistantFailure('연결하지 못했어요. 다시 물어봐 주세요.'),
      isAsking: false,
    });
    if (hasQuestion(turns)) {
      save();
    } else {
      removeStored('sessionStorage', STORAGE_KEY);
    }
    return null;
  }
}
