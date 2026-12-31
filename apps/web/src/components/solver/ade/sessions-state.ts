import {
  workspaceApproval,
  workspaceChatLine,
  workspaceThinking,
  type WorkspaceApproval,
  type WorkspaceThinking,
} from '@project-c/contracts';
import { z } from 'zod';

const stepSchema = z.object({
  callId: z.string(),
  status: z.string(),
  /** 예전 실행 이미지는 '도구 대상' 모양의 요약만 보낸다. */
  summary: z.string().optional(),
  tool: z.string().optional(),
  target: z.string().optional(),
  /** 이 단계를 맡은 하위 에이전트를 부른 도구의 번호 */
  parent: z.string().optional(),
  added: z.number().optional(),
  removed: z.number().optional(),
  created: z.boolean().optional(),
  lines: z.number().optional(),
  exitCode: z.number().optional(),
  blocked: z.string().optional(),
  durationMs: z.number().optional(),
});
const changedFileSchema = z.object({
  path: z.string(),
  created: z.boolean().optional(),
  added: z.number().optional(),
  removed: z.number().optional(),
});
export type ChangedFile = z.infer<typeof changedFileSchema>;
const turnSchema = z.object({
  requestId: z.string(),
  startedAt: z.number().optional(),
  endedAt: z.number().optional(),
  outcome: z.string().optional(),
  steps: z.array(stepSchema),
  files: z.array(changedFileSchema),
  copied: z.boolean().optional(),
  tree: z.string().optional(),
  branch: z.string().nullish(),
});
const lineSchema = workspaceChatLine.extend({
  images: z.number().optional(),
});
export type ChatLine = z.infer<typeof lineSchema>;
const permissionSchema = z.object({ callId: z.string(), summary: z.string() });
export type Permission = z.infer<typeof permissionSchema>;
const queuedSchema = z.object({
  requestId: z.string(),
  text: z.string(),
  images: z.number(),
});
export type QueuedRequest = z.infer<typeof queuedSchema>;
const dialogueSchema = z.object({
  messages: z.array(lineSchema),
  active: z.string().nullable(),
  partial: z.string(),
  permissions: z.array(permissionSchema),
  progress: z.array(stepSchema),
  interrupted: z.boolean(),
  model: z.string().optional(),
  history: z.array(lineSchema).optional(),
  turns: z.array(turnSchema).optional(),
  queue: z.array(queuedSchema).optional(),
  approval: workspaceApproval.optional(),
  thinking: workspaceThinking.nullish(),
  levels: z.array(workspaceThinking).optional(),
  tree: z.string().optional(),
});
const infoSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  createdAt: z.number(),
  removed: z.boolean(),
});

const eventSchema = z.discriminatedUnion('type', [
  dialogueSchema.extend({ type: z.literal('chat.sync') }),
  lineSchema.omit({ role: true }).extend({
    type: z.literal('chat.accepted'),
    requestId: z.string(),
    tree: z.string().optional(),
    branch: z.string().nullish(),
  }),
  z.object({
    type: z.literal('chat.delta'),
    requestId: z.string(),
    text: z.string(),
  }),
  z.object({
    type: z.literal('chat.done'),
    requestId: z.string(),
    reason: z.string(),
    files: z.array(changedFileSchema).default([]),
  }),
  permissionSchema.extend({ type: z.literal('tool.request') }),
  z.object({ type: z.literal('tool.resolved'), callId: z.string() }),
  stepSchema.extend({ type: z.literal('tool.progress') }),
  z.object({ type: z.literal('chat.queue'), items: z.array(queuedSchema) }),
  z.object({
    type: z.literal('chat.options'),
    approval: workspaceApproval,
    thinking: workspaceThinking.nullable(),
    levels: z.array(workspaceThinking),
  }),
  z.object({
    type: z.literal('chat.retry'),
    attempt: z.number(),
    maxAttempts: z.number().optional(),
  }),
  z.object({ type: z.literal('cli.interrupted') }),
]);
const packetSchema = z.discriminatedUnion('type', [
  dialogueSchema.extend({
    type: z.literal('session.state'),
    features: z.array(z.string()).default([]),
    sessions: z.array(dialogueSchema.extend(infoSchema.shape)).optional(),
  }),
  z.object({ type: z.literal('session.list'), sessions: z.array(infoSchema) }),
  z.object({
    type: z.literal('session.event'),
    session: z.string(),
    event: z.unknown(),
  }),
]);

export interface Step {
  readonly id: string;
  readonly status: 'running' | 'done' | 'failed';
  readonly tool: string;
  readonly target: string;
  readonly parent?: string;
  readonly added?: number;
  readonly removed?: number;
  readonly created?: boolean;
  readonly lines?: number;
  readonly exitCode?: number;
  readonly blocked?: string;
  readonly durationMs?: number;
}
/** 요청 하나를 받아 한 일 */
export interface Work {
  readonly steps: readonly Step[];
  readonly files: readonly ChangedFile[];
  readonly startedAt?: number;
  readonly endedAt?: number;
  readonly outcome?: string;
  /** 이 요청을 한 워크트리와 브랜치 */
  readonly tree?: string;
  readonly branch?: string | null;
  /** 포크로 이어받은 요청. 고친 파일은 원래 세션에서만 되돌린다. */
  readonly isCopied?: boolean;
}
export interface Session {
  readonly id: string;
  readonly title: string | null;
  readonly createdAt: number;
  /** 작업 공간을 복구하기 전의 대화 */
  readonly history: readonly ChatLine[];
  readonly messages: readonly ChatLine[];
  readonly active: string | null;
  readonly partial: string;
  readonly permissions: readonly Permission[];
  readonly isInterrupted: boolean;
  readonly works: Readonly<Record<string, Work>>;
  readonly queue: readonly QueuedRequest[];
  readonly approval: WorkspaceApproval;
  readonly thinking: WorkspaceThinking | null;
  readonly levels: readonly WorkspaceThinking[];
  /** 이 세션이 일하는 워크트리 */
  readonly tree: string;
  readonly retry: { readonly attempt: number; readonly max?: number } | null;
}
export interface SessionsState {
  readonly sessions: readonly Session[];
  readonly features: readonly string[];
}

function createSession(id: string): Session {
  return {
    id,
    title: null,
    createdAt: 0,
    history: [],
    messages: [],
    active: null,
    partial: '',
    permissions: [],
    isInterrupted: false,
    works: {},
    queue: [],
    approval: 'ask',
    thinking: null,
    levels: [],
    tree: 'main',
    retry: null,
  };
}
export const emptySessions: SessionsState = {
  sessions: [createSession('main')],
  features: [],
};

function toStep({
  callId,
  status,
  summary = '',
  tool,
  target,
  ...details
}: z.infer<typeof stepSchema>): Step {
  const at = summary.indexOf(' ');
  return {
    ...details,
    id: callId,
    tool: tool ?? (at < 0 ? summary : summary.slice(0, at)),
    target: target ?? (at < 0 ? '' : summary.slice(at + 1)),
    status:
      status === 'completed'
        ? 'done'
        : status === 'failed'
          ? 'failed'
          : 'running',
  };
}

function changeWork(
  session: Session,
  id: string,
  change: (work: Work) => Work,
): Session {
  const work = session.works[id] ?? { steps: [], files: [] };
  return { ...session, works: { ...session.works, [id]: change(work) } };
}

function putStep(steps: readonly Step[], step: Step): readonly Step[] {
  return steps.some(({ id }) => id === step.id)
    ? steps.map((item) => (item.id === step.id ? step : item))
    : [...steps, step];
}

function sync(
  session: Session,
  dialogue: z.infer<typeof dialogueSchema>,
): Session {
  const next: Session = {
    ...session,
    history: dialogue.history ?? session.history,
    messages: dialogue.messages,
    active: dialogue.active,
    partial: dialogue.partial,
    permissions: dialogue.permissions,
    isInterrupted: dialogue.interrupted,
    queue: dialogue.queue ?? [],
    approval: dialogue.approval ?? session.approval,
    thinking: dialogue.thinking ?? null,
    levels: dialogue.levels ?? [],
    tree: dialogue.tree ?? 'main',
    retry: null,
  };
  if (dialogue.turns) {
    return {
      ...next,
      works: Object.fromEntries(
        dialogue.turns.map(({ requestId, steps, copied, ...turn }) => [
          requestId,
          { ...turn, steps: steps.map(toStep), isCopied: copied },
        ]),
      ),
    };
  }
  // 예전 실행 이미지는 마지막 요청의 단계만 다시 보낸다. 앞의 것은 화면이 모아 둔 것을 쓴다.
  const last =
    dialogue.active ??
    dialogue.messages.findLast((line) => line.role === 'user')?.requestId;
  return last && dialogue.progress.length
    ? changeWork(next, last, (work) => ({
        ...work,
        steps: dialogue.progress.map(toStep).reduce(putStep, work.steps),
      }))
    : next;
}

function receiveEvent(session: Session, packet: unknown, now: number): Session {
  const parsed = eventSchema.safeParse(packet);
  if (!parsed.success) {
    return session;
  }
  const event = parsed.data;
  switch (event.type) {
    case 'chat.sync':
      return sync(session, event);
    case 'chat.accepted': {
      const { requestId, text, images, tree, branch } = event;
      const next: Session = {
        ...session,
        isInterrupted: false,
        messages: [
          ...session.messages,
          { role: 'user', requestId, text, images },
        ],
      };
      // 일하는 도중에 보낸 말은 앞 요청에 이어진다. 끝났다는 소식은 앞 요청의 번호로 온다.
      return session.active
        ? next
        : changeWork(
            { ...next, active: requestId, partial: '' },
            requestId,
            () => ({
              steps: [],
              files: [],
              startedAt: now,
              tree,
              branch,
            }),
          );
    }
    case 'chat.delta':
      return session.active === event.requestId
        ? { ...session, partial: session.partial + event.text, retry: null }
        : session;
    case 'chat.done': {
      const { requestId, reason, files } = event;
      return changeWork(
        {
          ...session,
          active: null,
          partial: '',
          permissions: [],
          retry: null,
          isInterrupted: reason === 'interrupted',
          messages: session.partial
            ? [
                ...session.messages,
                { role: 'agent', text: session.partial, requestId },
              ]
            : session.messages,
        },
        requestId,
        (work) => ({ ...work, files, endedAt: now, outcome: reason }),
      );
    }
    case 'tool.request':
      return {
        ...session,
        permissions: [
          ...session.permissions,
          { callId: event.callId, summary: event.summary },
        ],
      };
    case 'tool.resolved':
      return {
        ...session,
        permissions: session.permissions.filter(
          ({ callId }) => callId !== event.callId,
        ),
      };
    case 'tool.progress':
      return session.active
        ? changeWork(session, session.active, (work) => ({
            ...work,
            steps: putStep(work.steps, toStep(event)),
          }))
        : session;
    case 'chat.queue':
      return { ...session, queue: event.items };
    case 'chat.options': {
      const { approval, thinking, levels } = event;
      return { ...session, approval, thinking, levels };
    }
    case 'chat.retry':
      return {
        ...session,
        retry: event.attempt
          ? { attempt: event.attempt, max: event.maxAttempts }
          : null,
      };
    case 'cli.interrupted':
      return { ...session, isInterrupted: true, active: null };
    default:
      throw new Error(`처리하지 않은 소식: ${event satisfies never}`);
  }
}

function change(
  state: SessionsState,
  id: string,
  update: (session: Session) => Session,
): SessionsState {
  return {
    ...state,
    sessions: state.sessions.map((session) =>
      session.id === id ? update(session) : session,
    ),
  };
}

export function receiveSessions(
  state: SessionsState,
  packet: unknown,
  now: number,
): SessionsState {
  const parsed = packetSchema.safeParse(packet);
  if (!parsed.success) {
    return change(state, 'main', (main) => receiveEvent(main, packet, now));
  }
  const event = parsed.data;
  const known = (id: string) =>
    state.sessions.find((session) => session.id === id) ?? createSession(id);
  switch (event.type) {
    case 'session.state': {
      const { features } = event;
      if (!event.sessions) {
        return { features, sessions: [sync(known('main'), event)] };
      }
      return {
        features,
        sessions: event.sessions
          .filter((session) => !session.removed)
          .map(({ id, title, createdAt, ...dialogue }) => ({
            ...sync(
              known(id),
              // 첫 세션의 복구한 대화는 예전 웹도 읽는 자리에 있다.
              id === 'main'
                ? { ...dialogue, history: event.history }
                : dialogue,
            ),
            title,
            createdAt,
          })),
      };
    }
    case 'session.list':
      return {
        ...state,
        sessions: event.sessions
          .filter((session) => !session.removed)
          .map(({ id, title, createdAt }) => ({
            ...known(id),
            title,
            createdAt,
          })),
      };
    case 'session.event':
      return change(state, event.session, (session) =>
        receiveEvent(session, event.event, now),
      );
    default:
      throw new Error(`처리하지 않은 소식: ${event satisfies never}`);
  }
}

export type SessionStatus = 'idle' | 'running' | 'waiting';
export function statusOf(session: Session): SessionStatus {
  return session.permissions.length
    ? 'waiting'
    : session.active
      ? 'running'
      : 'idle';
}

/** 마지막으로 일한 때. 목록에서 최근 것을 위에 놓는다. */
export function lastUsed(session: Session): number {
  return Math.max(
    session.createdAt,
    ...Object.values(session.works).map(
      (work) => work.endedAt ?? work.startedAt ?? 0,
    ),
  );
}
