import { z } from 'zod';
import type { ProblemDetails, ProblemSummary } from '../problems/problem';
import { SKILLS } from '../report/skills';

export type Problem = ProblemDetails & { readonly agent: string };

const turnSchema = z.object({
  question: z.string(),
  reply: z.string(),
  time: z.number(),
});

const sourceSchema = z.object({
  person: z.string(),
  index: z.number().int().nonnegative(),
});

const fileSchema = z.object({ name: z.string(), text: z.string() });
const chatSchema = z.object({
  agent: z.string().optional(),
  draft: z.string(),
  source: sourceSchema.nullable(),
  attachment: fileSchema.nullable(),
  turns: z.array(
    turnSchema.extend({
      source: sourceSchema.nullable(),
      file: z.string().nullable(),
    }),
  ),
});

export const studioSchema = z
  .object({
    chats: z.array(chatSchema).min(1),
    active: z.number().int().nonnegative(),
    threads: z.array(
      z.object({
        person: z.string(),
        draft: z.string(),
        turns: z.array(turnSchema),
      }),
    ),
    files: z.array(fileSchema),
    opened: z.array(z.string()),
  })
  .refine((state) => state.active < state.chats.length);

export type Studio = z.infer<typeof studioSchema>;
export type Chat = z.infer<typeof chatSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Thread = Studio['threads'][number];
export type WorkFile = z.infer<typeof fileSchema>;
export type Contact = {
  readonly channel: '업무' | '기획' | '평가';
  readonly person: string;
  readonly role: string;
  readonly suggestion: string;
  readonly detail: string;
};

export const STATEMENT = '문제 설명.md';
export const CRITERIA = '평가 기준.md';

export const ANSWER = 'solution.md';
export const TASK =
  '고객에게 필요한 조건을 확인하고, 받은 자료로 해결책을 만든 뒤 테스트해 주세요.';

export function getFiles(problem: ProblemDetails, studio: Studio): WorkFile[] {
  return [
    {
      name: STATEMENT,
      text: `# ${problem.title}\n\n${problem.client} · ${problem.request}\n\n## 수행 과제\n${TASK}`,
    },
    { name: CRITERIA, text: `# 평가 기준\n\n${describeCriteria()}` },
    ...problem.materials.map(({ path, description }) => ({
      name: path,
      text: `${description}\n\n예시 화면에서는 자료 설명만 제공합니다.`,
    })),
    ...studio.files,
  ];
}

export function createChat(): Chat {
  return { draft: '', source: null, attachment: null, turns: [] };
}
export function createStudio(): Studio {
  return {
    chats: [createChat()],
    active: 0,
    threads: [],
    files: [
      { name: ANSWER, text: '' },
      { name: 'notes.md', text: '' },
    ],
    opened: [],
  };
}
// Only sent messages belong to the submission, never an unfinished prompt or attachment.
export function archiveStudio(studio: Studio): Studio {
  return {
    ...studio,
    chats: studio.chats.map((chat) => ({
      ...createChat(),
      agent: chat.agent,
      turns: chat.turns,
    })),
    threads: studio.threads
      .filter((thread) => thread.turns.length > 0)
      .map((thread) => ({ ...thread, draft: '' })),
    opened: [],
  };
}
export function getTitle(chat: Chat, index: number): string {
  return chat.turns[0]?.question.split('\n')[0] ?? '세션 ' + (index + 1);
}
export function updateChat(studio: Studio, change: Partial<Chat>): Studio {
  return {
    ...studio,
    chats: studio.chats.map((chat, index) =>
      index === studio.active ? { ...chat, ...change } : chat,
    ),
  };
}
export function getThread(studio: Studio, person: string): Thread {
  return (
    studio.threads.find((thread) => thread.person === person) ?? {
      person,
      draft: '',
      turns: [],
    }
  );
}
export function updateThread(studio: Studio, thread: Thread): Studio {
  return {
    ...studio,
    threads: [
      thread,
      ...studio.threads.filter((saved) => saved.person !== thread.person),
    ],
  };
}
export function getSource(
  studio: Studio,
  source: Source | null,
): string | undefined {
  return source
    ? getThread(studio, source.person).turns[source.index]?.reply
    : undefined;
}
export function fileNameForCreation(input: string): string {
  const name = input.trim().normalize('NFC');
  return name && !name.includes('.') ? name + '.md' : name;
}

export function changeText(studio: Studio, change: WorkFile): Studio {
  return {
    ...studio,
    files: studio.files.map((file) =>
      file.name === change.name ? change : file,
    ),
  };
}

export function getFileError(name: string, files: WorkFile[]): string {
  if (
    !name ||
    name.length > 63 ||
    /[\\/:*?"<>|]/.test(name) ||
    name.endsWith('.')
  ) {
    return '파일 이름을 확인해 주세요.';
  }
  if (
    files.some(
      (file) => file.name.normalize('NFC').toLowerCase() === name.toLowerCase(),
    )
  ) {
    return '같은 이름의 파일이 있습니다.';
  }
  return '';
}

function describeCriteria(): string {
  return SKILLS.map((skill) => `${skill} · 100점 만점`).join('\n');
}

export function getContacts(problem: ProblemSummary): Contact[] {
  return [
    {
      channel: '업무',
      person: problem.client,
      role: '문제 상황과 원본 자료',
      suggestion: '제공된 자료를 다시 확인해 주세요.',
      detail: problem.request,
    },
    {
      channel: '기획',
      person: '기획 담당자',
      role: '요구 사항과 제출 형식',
      suggestion: '어떤 내용을 제출해야 하나요?',
      detail: TASK,
    },
    {
      channel: '평가',
      person: '평가 담당자',
      role: '평가 항목과 배점',
      suggestion: '어떤 기준으로 평가하나요?',
      detail: describeCriteria(),
    },
  ];
}

// The web demo uses only public problem material and the user's selected file.
export function getContactReply(contact: Contact, question: string): string {
  if (/정답|모범 답안|대신 풀/.test(question)) {
    return '정답은 제공하지 않아요. ' + contact.role + '에 관해 질문해 주세요.';
  }
  const terms = question.split(/\s+/).filter((word) => word.length >= 2);
  const lines = contact.detail
    .split('\n')
    .filter((line) => terms.some((word) => line.includes(word)));
  return lines.length ? lines.join('\n') : contact.detail;
}

export function getFeedback(answer: string): string {
  const content = answer.trim();
  if (!content) return '작성한 내용이 없습니다.';
  return (
    `${content.split('\n').length}줄 · ${content.length}자\n` +
    (/테스트|검증|test/i.test(content)
      ? '검증 관련 표현이 있습니다.'
      : '테스트 방법과 결과를 기록했는지 확인해 주세요.')
  );
}

function suggestNextStep(problem: ProblemSummary, question: string): string {
  if (/배점|평가|채점|점수/.test(question)) return describeCriteria();
  if (/요구|제출|형식/.test(question)) return TASK;
  return `“${problem.request}”라는 요청에서 시작해 볼까요? ${problem.client}에 기대하는 결과와 예외 사례를 물어보세요.`;
}

export function sendPrompt(
  problem: ProblemSummary,
  studio: Studio,
  time: number,
): Studio {
  const chat = studio.chats[studio.active];
  const question = chat.draft.trim();
  if (!question) {
    return studio;
  }
  const quote = getSource(studio, chat.source);
  const context = quote ? `${question}\n${quote}` : question;
  const reply = chat.attachment
    ? `${chat.attachment.name} 모의 점검\n${getFeedback(chat.attachment.text)}`
    : suggestNextStep(problem, context);
  const turn = {
    question,
    reply,
    time,
    source: chat.source,
    file: chat.attachment?.name ?? null,
  };
  return updateChat(studio, { ...createChat(), turns: [...chat.turns, turn] });
}
