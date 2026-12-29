import { z } from 'zod';
import type { ProblemDetails } from '../problems/problem';
import { attachmentSchema } from './submission-files';
import { inspectImplementation } from './implementation';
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
    attachments: z.array(attachmentSchema).optional(),
    responses: z.record(z.string(), z.string()).optional(),
    opened: z.array(z.string()),
  })
  .refine((state) => state.active < state.chats.length);

export type Studio = z.infer<typeof studioSchema>;
export type Chat = z.infer<typeof chatSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Thread = Studio['threads'][number];
export type WorkFile = z.infer<typeof fileSchema> & {
  readonly original?: boolean;
  readonly size?: number;
  readonly modified?: boolean;
};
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
  problem: Pick<ProblemDetails, 'client' | 'request' | 'practice'>,
): string {
  if (!problem.practice) {
    return TASK;
  }
  if (problem.practice.statement) {
    return problem.practice.statement;
  }
  return problem.practice.sections
    .map((section) =>
      [
        `## ${section.title}`,
        ...(section.intro ? [section.intro] : []),
        ...section.items.map((line) => '- ' + line),
      ].join('\n'),
    )
    .join('\n\n');
}

export function getAnswerFile(
  problem: Pick<ProblemDetails, 'practice'>,
  editable: readonly WorkFile[],
): string | undefined {
  if (!problem.practice) {
    return ANSWER;
  }
  return (editable.find((file) => file.text.trim()) ?? editable[0])?.name;
}

export function getFiles(problem: ProblemDetails, studio: Studio): WorkFile[] {
  if (problem.practice) {
    return [
      {
        name: STATEMENT,
        original: !!problem.practice.statement,
        text:
          problem.practice.statement ??
          [`# ${problem.title}`, problem.request, getTask(problem)]
            .filter(Boolean)
            .join('\n\n'),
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
  return reviewSubmission(problem, files).missing;
}

export function reviewSubmission(
  problem: ProblemDetails,
  files: readonly WorkFile[],
): { languages: string[]; missing: string[] } {
  const written = files.filter((file) => file.text.trim());
  if (!problem.practice) {
    return {
      languages: [],
      missing: written.some((file) => file.name === ANSWER) ? [] : [ANSWER],
    };
  }
  const { implementation, deliverables } = problem.practice;
  const result = implementation
    ? inspectImplementation(implementation, written)
    : { languages: [], missing: [] };
  if (deliverables) {
    const absent = deliverables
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
    return { ...result, missing: [...result.missing, ...absent] };
  }
  if (
    implementation ||
    (!problem.practice.acceptFiles &&
      problem.practice.sections.some((section) => section.collectAnswers)) ||
    problem.practice.submissionLinks.some((link) => !link.optional)
  ) {
    return result;
  }
  const hasChanges = written.some(
    (file) =>
      !problem.materials.some(
        (material) =>
          material.path === file.name && material.text === file.text,
      ),
  );
  return { languages: [], missing: hasChanges ? [] : ['작성한 파일'] };
}

export function createChat(): Chat {
  return { draft: '', source: null, attachment: null, turns: [] };
}
export function createStudio(problem?: ProblemDetails): Studio {
  return {
    chats: [createChat()],
    active: 0,
    threads: [],
    files: problem?.practice
      ? problem.materials
          .filter((file) => file.editable)
          .map((file) => ({ name: file.path, text: file.text ?? '' }))
      : [
          { name: ANSWER, text: '' },
          { name: 'notes.md', text: '' },
        ],
    opened: [],
  };
}
// 이전 버전에서 자동으로 만든 양식이다. 앞부분의 파일명이 일치할 때 빈 항목만 걷어 낸다.
const retiredTemplates: Readonly<Record<string, readonly string[]>> = {
  'game-ops': ['src/index.html', 'README.md', 'AGENTS.md'],
  respaid: ['PLAN.md'],
  'supplios-workflow': ['AI_TRANSCRIPT.md', 'DECISIONS.md'],
  'tangible-support': [
    'triage.md',
    'communication.md',
    'own-time.md',
    'ai-usage.md',
  ],
  'cityinnovate-pm': ['로드맵.md', '개선안.md'],
  'feedme-dining': ['분석.md', '코드.txt'],
  'gdpval-bazaar': ['제출.md'],
  'gdpval-presses': ['제출.md'],
  'gdpval-shipping': ['제출.md'],
  'gdpval-turnover': ['제출.md'],
  'heroku-scheduler': ['시안.txt'],
  'iron-software': [
    'IronBarcode.Tests.csproj',
    'QrCodeTests.cs',
    'Pdf417Tests.cs',
    'README.md',
  ],
  'jtl-backend': [
    'README.md',
    'src/Program.cs',
    'requests.http',
    'ai-journey/prompts.md',
  ],
  'jtl-devops': [
    'README.md',
    'Dockerfile',
    'RUNBOOK.md',
    'ai-journey/prompts.md',
  ],
  'jtl-frontend': [
    'README.md',
    'package.json',
    'turbo.json',
    'apps/web/src/main.tsx',
    'ai-journey/prompts.md',
  ],
  juntos: [
    'README.md',
    'package.json',
    'ai-journey/README.md',
    'ai-journey/prompts.md',
    'ai-journey/learnings.md',
  ],
  'krafton-interview': ['연습.md'],
  'mcfox-ux': ['flow.md'],
  mimo: ['src/App.jsx', 'README.md'],
  'mirantus-pm': ['제출.txt'],
  'myrealtrip-booking': ['여행.md'],
  'nasa-habitat': ['설계.md'],
  'nasa-outdoors': ['날씨.md'],
  'oliveyoung-wellness': ['기획전.md'],
  'sk-shuttle': ['배차안.md'],
  studio65: ['README.md', 'write-up.md'],
  'technology-advice': [
    'NOTES.md',
    'app/Http/Controllers/SatelliteController.php',
    'tests/Feature/SatelliteApiTest.php',
  ],
  'toss-scheduling': ['답변.md', '결과물.txt'],
  tracksuit: [
    'models/sources.yml',
    'models/dim_customers.sql',
    'models/fct_subscriptions.sql',
    'models/monthly_grr.sql',
    'models/schema.yml',
    'SUBMISSION.md',
    'PROMPTS.md',
  ],
  'tracksuit-retention': ['제출.txt'],
};

// 초기 언어 선택과 공통 문서의 표시 순서가 버전에 따라 달랐다.
const musinsaDocuments = [
  'README.md',
  'AGENTS.md',
  'docs/REQUIREMENTS.md',
  'docs/API.md',
  'prompts/session.md',
];
const musinsaLanguages = [
  ['src/main.py', 'requirements.txt'],
  ['src/server.js', 'package.json'],
  ['src/main/java/Main.java', 'build.gradle'],
  ['src/main/kotlin/Main.kt', 'build.gradle.kts'],
];

function musinsaTemplateSize(files: readonly WorkFile[]): number {
  const prefix = files.slice(0, 7).map((file) => file.name);
  if (!musinsaDocuments.every((name) => prefix.includes(name))) return 0;
  if (
    musinsaLanguages.some((pair) => pair.every((name) => prefix.includes(name)))
  )
    return 7;
  return musinsaDocuments.every((name) => prefix.slice(0, 5).includes(name))
    ? 5
    : 0;
}

export function removeEmptyTemplates(id: string, studio: Studio): Studio {
  const retired = retiredTemplates[id];
  let count = retired?.every(
    (name, index) => studio.files[index]?.name === name,
  )
    ? retired.length
    : 0;
  if (id === 'supplios-workflow' && studio.files[0]?.name === '제출.md') {
    count = 1;
  } else if (id === 'musinsa') {
    count = musinsaTemplateSize(studio.files);
  } else if (
    id === 'wolt-delivery' &&
    studio.files[0]?.name === 'README.md' &&
    studio.files[2]?.name.startsWith('tests/')
  ) {
    count = 3;
  } else if (
    (id === 'musinsa-size' || id === 'musinsa-pickup') &&
    studio.files[0]?.name === 'main.py'
  ) {
    count = 1;
  }
  if (!count) return studio;
  const files = studio.files.filter(
    (file, index) => index >= count || file.text !== '',
  );
  return {
    ...studio,
    files,
    opened: studio.opened.filter(
      (name) =>
        !studio.files
          .slice(0, count)
          .some((file) => file.name === name && !file.text),
    ),
  };
}

// 대화는 전송한 내용만 보관한다. 과제 답변과 결과물 첨부는 유지한다.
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
    !['Dockerfile', 'Makefile', 'Procfile', 'gradlew', 'mvnw'].includes(leaf)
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
  problem: Pick<ProblemDetails, 'client' | 'request' | 'practice'>,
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
        role: '요구사항',
        suggestion: '무엇을 제출해야 하나요?',
        detail: getTask(problem),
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
  problem: Pick<ProblemDetails, 'client' | 'request' | 'practice'>,
  question: string,
): string {
  if (problem.practice) {
    return getContactReply(getContacts(problem)[1], question);
  }
  if (/배점|평가|채점|점수/.test(question)) return describeCriteria();
  if (/요구|제출|형식/.test(question)) return TASK;
  return `“${problem.request}”라는 요청에서 시작해 볼까요? ${problem.client}에 기대하는 결과와 예외 사례를 물어보세요.`;
}

export function sendPrompt(
  problem: Pick<ProblemDetails, 'client' | 'request' | 'practice'>,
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
    ? problem.practice
      ? `${chat.attachment.name} · ${chat.attachment.text.length}자`
      : `${chat.attachment.name} 모의 점검\n${getFeedback(chat.attachment.text)}`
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
