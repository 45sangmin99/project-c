import { z } from 'zod';
import { mailSchema } from './mailbox';

const turnSchema = z.object({
  question: z.string(),
  reply: z.string(),
  attachment: z.string().optional(),
  sentAt: z.string().optional(),
});
export const reviewSchema = z.object({
  id: z.string().regex(/^U\d+$/),
  status: z.enum(['미검토', '검토 보류', '조사 요청', '검토 종료']),
  note: z.string().max(2000),
});
const workSchema = z.object({
  elapsed: z.number().nonnegative().default(0),
  mail: mailSchema.prefault({}),
  chat: z.array(turnSchema).default([]),
  agent: z.array(turnSchema).default([]),
  claude: z.array(turnSchema).default([]),
  notes: z.string().default(''),
  source: z.string().default(''),
  preview: z.string().default(''),
  reviews: z.array(reviewSchema).default([]),
  answers: z.array(z.string()).length(3).default(['', '', '']),
  submitted: z.boolean().default(false),
});
export type Work = z.infer<typeof workSchema>;
export const INITIAL_WORK = workSchema.parse({});
export const QUESTIONS = [
  '운영팀의 어떤 문제를 먼저 해결하려 했고, 왜 그렇게 판단했나요?',
  'AI와 어떻게 작업을 나눴나요? 결과를 직접 확인하고 수정한 부분을 적어 주세요.',
  '지금 만든 도구로 중요한 신고를 놓칠 수 있는 상황은 무엇인가요?',
];

const PASS_SCORE = 70;
export const GRADING_NOTE = `실행과 기록 여부로 계산하는 연습용 점수입니다. 답변의 내용과 앱의 정확성은 평가하지 않아요. ${PASS_SCORE}점 이상이면 통과합니다.`;

type Grade = {
  parts: { item: string; max: number; points: number; detail: string }[];
  score: number;
  passed: boolean;
};

export function evaluate(work: Work): Grade {
  const hasPreview = Boolean(work.preview.trim());
  const hasReview = work.reviews.some(
    (review) => review.note.trim() && review.status !== '미검토',
  );
  const hasChat = work.chat.length > 0;
  const hasNotes = Boolean(work.notes.trim());
  const answerCount = work.answers.filter((answer) => answer.trim()).length;
  const parts = [
    {
      item: '조사 도구 실행과 검토 기록',
      max: 40,
      points: (hasPreview ? 20 : 0) + (hasReview ? 20 : 0),
      detail: [
        hasPreview ? '조사 도구 실행 완료' : '조사 도구 미실행',
        hasReview
          ? '검토 상태와 사유 기록 완료'
          : '검토 상태와 사유를 함께 남긴 기록 없음',
      ].join(' · '),
    },
    {
      item: '담당자 대화와 협업 기록',
      max: 30,
      points: (hasChat ? 15 : 0) + (hasNotes ? 15 : 0),
      detail: [
        hasChat
          ? `담당자와 대화 ${work.chat.length}회`
          : '담당자와 대화한 기록 없음',
        hasNotes ? 'AI 협업 메모 작성 완료' : 'AI 협업 메모 미작성',
      ].join(' · '),
    },
    {
      item: '풀이 회고',
      max: 30,
      points: answerCount * 10,
      detail: `${QUESTIONS.length}문항 중 ${answerCount}문항에 답변`,
    },
  ];
  const score = parts.reduce((total, part) => total + part.points, 0);
  return { parts, score, passed: score >= PASS_SCORE };
}

const STORAGE_KEY = 'ai-baekjoon:desktop:1024:v1';

export function loadWork(): Work {
  return workSchema.parse(
    JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'),
  );
}
export function saveWork(work: Work): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(work));
}
