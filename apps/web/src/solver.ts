import { z } from 'zod';
import { getRubric, type Problem } from './catalog';
import { evaluateAnswer } from './grading';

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

export function answerFileName(problem: Problem): string {
  if (problem.type === 'AI 실습') {
    return 'prompt.md';
  }
  if (problem.type === '코테') {
    return problem.id === 'coupon' ? 'solution.js' : 'solution.txt';
  }
  return problem.solution ? 'answer.txt' : 'solution.md';
}
export function createChat(): Chat {
  return { draft: '', source: null, attachment: null, turns: [] };
}
export function createStudio(): Studio {
  return {
    chats: [createChat()],
    active: 0,
    threads: [],
    files: [{ name: 'notes.md', text: '' }],
    opened: [],
  };
}
// Only sent messages belong to the submission, never an unfinished prompt or attachment.
export function archiveStudio(studio: Studio): Studio {
  return {
    ...studio,
    chats: studio.chats.map((chat) => ({ ...createChat(), turns: chat.turns })),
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
export function getFileError(name: string, files: WorkFile[]): string {
  if (
    !name ||
    name.length > 60 ||
    /[\\/:*?"<>|]/.test(name) ||
    /^\.+$/.test(name)
  ) {
    return '파일 이름을 확인해 주세요.';
  }
  if (files.some((file) => file.name.toLowerCase() === name.toLowerCase())) {
    return '같은 이름의 파일이 있습니다.';
  }
  return '';
}

const SUBJECTS: Record<string, string> = {
  coupon: '프로모션 운영팀',
  queue: '주문 운영팀',
  audit: '매출 담당자',
  support: '고객지원팀',
  cart: '데이터 분석팀',
  scope: '검색 운영팀',
  meeting: '회의 진행자',
  workflow: '배포 운영팀',
  ratio: '실험 담당자',
};

export function describeCriteria(problem: Problem): string {
  return (
    getRubric(problem)
      .map((row) => `${row.name} · ${row.points}점`)
      .join('\n') + `\n${problem.solution ? 100 : 70}점 이상이면 통과합니다.`
  );
}
export function getContacts(problem: Problem): Contact[] {
  return [
    {
      channel: '업무',
      person: SUBJECTS[problem.id] ?? '운영 담당자',
      role: '문제 상황과 원본 자료',
      suggestion: '제공된 자료를 다시 확인해 주세요.',
      detail: problem.scenario,
    },
    {
      channel: '기획',
      person: '기획 담당자',
      role: '요구 사항과 제출 형식',
      suggestion: '어떤 내용을 제출해야 하나요?',
      detail: problem.task,
    },
    {
      channel: '평가',
      person: '평가 담당자',
      role: '평가 항목과 배점',
      suggestion: '어떤 기준으로 평가하나요?',
      detail: describeCriteria(problem),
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

export function getFeedback(problem: Problem, answer: string): string {
  if (problem.solution) {
    return '정답 일치 여부는 제출 후 확인할 수 있습니다.';
  }
  const { checks } = evaluateAnswer(problem, answer);
  return getRubric(problem)
    .map((row, index) => `${checks[index] ? '확인' : '보완'} · ${row.name}`)
    .join('\n');
}

function suggestNextStep(problem: Problem, question: string): string {
  if (/배점|평가|채점|점수/.test(question)) {
    return getRubric(problem)
      .map((row) => `${row.name} · ${row.points}점`)
      .join('\n');
  }
  if (/요구|제출|형식/.test(question)) {
    return problem.task;
  }
  switch (problem.id) {
    case 'coupon':
      return '할인 기준 금액의 직전, 기준값, 직후를 비교해 보세요. 소수점 아래 금액이 남는 사례를 따로 추가하면 반올림 규칙도 점검할 수 있어요.';
    case 'queue':
      return '우선순위가 같은 주문과 다른 주문을 섞어서 처리 순서를 확인해 보세요. 빈 대기열에서 꺼낼 때의 반환값도 정해 보세요.';
    case 'audit':
      return '주문 번호는 같고 행이 여러 개인 사례와 금액만 같은 서로 다른 주문을 따로 테스트해 보세요.';
    case 'support':
      return '문의에서 고객이 원하는 조치를 먼저 찾아보세요. 배송과 환불을 함께 언급한 경우에는 어떤 조건으로 담당자를 고를지 정하고, 분류와 근거가 모두 출력되는지 확인하세요.';
    case 'meeting':
      return '문장에서 약속한 행동을 하나씩 분리한 뒤 담당자와 기한을 연결해 보세요. 언급되지 않은 값은 어떻게 표시할지도 정해야 해요.';
    case 'cart':
      return '각 단계의 인원을 직전 단계 인원으로 나눠 개편 전후를 비교해 보세요. 차이가 큰 구간을 찾으면, 원인 가설 하나와 이를 확인할 실험을 연결하세요.';
    case 'scope':
      return '어떤 사용자가 언제 느리다고 느끼는지, 어느 구간을 개선할지와 성공을 어떤 수치로 판단할지 나눠 질문해 보세요.';
    case 'workflow':
      return '같은 장애로 묶을 조건과 새 알림을 보내는 조건을 따로 정의해 보세요. 여러 서비스에서 동시에 장애가 났을 때도 확인해 보세요.';
    case 'ratio':
      return '각 그룹의 가입자 수를 해당 그룹의 방문자 수로 나누고 백분율로 바꿔 보세요. 두 백분율의 차이를 구할 때 단위에 주의하세요.';
    default:
      return problem.task;
  }
}
export function sendPrompt(
  problem: Problem,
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
    ? `${chat.attachment.name} 모의 점검\n${getFeedback(problem, chat.attachment.text)}`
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
