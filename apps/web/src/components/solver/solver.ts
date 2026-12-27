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

export function getTask(
  problem: ProblemSummary & Pick<ProblemDetails, 'practice'>,
): string {
  if (!problem.practice) {
    return TASK;
  }
  return problem.practice.sections
    .map((section) =>
      [`## ${section.title}`, ...section.items.map((line) => '- ' + line)].join(
        '\n',
      ),
    )
    .join('\n\n');
}

export function getAnswerFile(problem: ProblemDetails): string {
  return problem.practice?.starters[0] ?? ANSWER;
}

export function getFiles(problem: ProblemDetails, studio: Studio): WorkFile[] {
  if (problem.practice) {
    const { criteria, sourceUrl } = problem.practice;
    return [
      {
        name: STATEMENT,
        text: [
          `# ${problem.title}`,
          problem.client + ' · ' + problem.request,
          getTask(problem),
          sourceUrl,
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
      {
        name: CRITERIA,
        text: ['# 제출 전 확인', ...criteria.map((line) => '- ' + line)].join(
          '\n\n',
        ),
      },
      ...problem.materials
        .filter((file) => !file.editable)
        .map((file) => ({ name: file.path, text: file.text ?? '' })),
      ...studio.files,
    ];
  }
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

/** 한 항목에 여러 제출 방법이 있으면 그중 하나만 충족해도 된다. */
export function getMissingFiles(
  problem: ProblemDetails,
  files: readonly WorkFile[],
): string[] {
  const written = files.filter((file) => file.text.trim());
  if (!problem.practice) {
    return written.some((file) => file.name === ANSWER) ? [] : [ANSWER];
  }
  if (problem.practice.deliverables) {
    return problem.practice.deliverables
      .filter(
        (rule) =>
          !written.some(
            (file) =>
              !rule.exclude?.includes(file.name) &&
              rule.paths.some((path) =>
                path.endsWith('/')
                  ? file.name.startsWith(path)
                  : file.name === path,
              ),
          ),
      )
      .map((rule) => rule.label);
  }
  const hasChanges = written.some(
    (file) =>
      !problem.materials.some(
        (material) =>
          material.path === file.name && material.text === file.text,
      ),
  );
  return hasChanges ? [] : ['작성한 파일'];
}

export function createChat(): Chat {
  return { draft: '', source: null, attachment: null, turns: [] };
}
export function createStudio(
  problem?: ProblemDetails,
  language?: string,
): Studio {
  const languages = problem?.practice?.languages;
  const template =
    languages?.find((option) => option.name === language) ?? languages?.[0];
  return {
    chats: [createChat()],
    active: 0,
    threads: [],
    files: problem?.practice
      ? [
          ...[...problem.practice.starters, ...(template?.files ?? [])].map(
            (name) => ({ name, text: '' }),
          ),
          ...problem.materials
            .filter((file) => file.editable)
            .map((file) => ({ name: file.path, text: file.text ?? '' })),
        ]
      : [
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
  const leaf = name.split('/').at(-1);
  return leaf &&
    !leaf.includes('.') &&
    !['Dockerfile', 'Makefile', 'Procfile'].includes(leaf)
    ? name + '.md'
    : name;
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

/** 새 프로젝트 파일은 기존 파일을 폴더로 쓰거나 폴더를 덮을 수 없다. */
export function getPathError(path: string, files: WorkFile[]): string {
  if (
    path.length > 200 ||
    path
      .split('/')
      .some((part) => part !== part.trim() || getFileError(part, []) !== '')
  ) {
    return '폴더와 파일 이름을 확인해 주세요.';
  }
  const key = path.normalize('NFC').toLowerCase();
  for (const file of files) {
    const existing = file.name.normalize('NFC').toLowerCase();
    if (
      key === existing ||
      key.startsWith(existing + '/') ||
      existing.startsWith(key + '/')
    ) {
      return '이미 사용 중인 경로입니다.';
    }
  }
  return '';
}

function describeCriteria(): string {
  return SKILLS.map((skill) => `${skill} · 100점 만점`).join('\n');
}

export function getContacts(
  problem: ProblemSummary & Pick<ProblemDetails, 'practice'>,
): Contact[] {
  if (problem.practice) {
    return [
      {
        channel: '업무',
        person: problem.practice.sourceUrl ? '과제 안내' : '김운영',
        role: problem.client,
        suggestion: '과제의 목표는 무엇인가요?',
        detail: problem.request,
      },
      {
        channel: '기획',
        person: '문제 자료',
        role: '공개된 요구사항',
        suggestion: '어떤 파일을 제출해야 하나요?',
        detail: problem.practice.sections
          .flatMap((section) => section.items)
          .join('\n'),
      },
      {
        channel: '평가',
        person: '제출 전 확인',
        role: '연습용 점검 항목',
        suggestion: '어떤 부분을 확인하나요?',
        detail: problem.practice.criteria.join('\n'),
      },
    ];
  }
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

function suggestNextStep(
  problem: ProblemSummary & Pick<ProblemDetails, 'practice'>,
  question: string,
): string {
  if (problem.practice) {
    const { criteria } = problem.practice;
    return /테스트|검증|평가|채점/.test(question)
      ? criteria.join('\n')
      : getContactReply(getContacts(problem)[1], question);
  }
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
