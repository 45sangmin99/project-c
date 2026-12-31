import { z } from 'zod';
import { workspaceProblem } from './workspaces.js';
import { writtenGrade } from './written.js';

const problemIds = z.array(workspaceProblem).max(5);
const jobUrls = z.array(z.url({ protocol: /^https$/ })).max(5);

const goalTerm = z.string().trim().min(1).max(100);
/** 브라우저에 저장한 준비 목표 */
const practiceGoalSchema = z.strictObject({
  company: goalTerm.optional(),
  role: goalTerm.optional(),
});

/** 서버는 대화를 저장하지 않는다. 화면이 최근 대화를 함께 보낸다. */
export const assistantRequestSchema = z.strictObject({
  messages: z
    .array(
      z.discriminatedUnion('role', [
        z.strictObject({
          role: z.literal('user'),
          text: z.string().trim().min(1).max(1000),
        }),
        z.strictObject({
          role: z.literal('assistant'),
          text: z.string().trim().min(1).max(1000),
          /** 그 답변에서 보여 준 카드. "두 번째 문제" 같은 말을 알아듣는 데 쓴다. */
          problemIds: problemIds.optional(),
          jobUrls: jobUrls.optional(),
        }),
      ]),
    )
    .min(1)
    .max(9)
    .refine((messages) => messages.at(-1)?.role === 'user', {
      message: '마지막 대화는 사용자의 말이어야 합니다.',
    }),
  /** 목록에 없는 공고의 내용 */
  posting: z.string().trim().min(1).max(8000).optional(),
  goal: practiceGoalSchema.optional(),
});
export type AssistantRequest = z.infer<typeof assistantRequestSchema>;

export const practiceProgressSchema = z.enum([
  'not-started',
  'in-progress',
  'paused',
  'submitted',
  'completed',
]);
export type PracticeProgress = z.infer<typeof practiceProgressSchema>;

export const jobStatusSchema = z.enum(['upcoming', 'open', 'closed']);
export type JobStatus = z.infer<typeof jobStatusSchema>;

/** 제출 결과 하나. 채점된 문장을 그대로 옮기고 모델이 다시 쓰지 않는다. */
export const practiceResultSchema = z.object({
  problemId: workspaceProblem,
  title: z.string(),
  client: z.string(),
  submittedAt: z.iso.datetime().nullable(),
  /** 평가를 받지 않았으면 null이다. */
  grade: z
    .object({
      scores: writtenGrade.shape.scores,
      summary: z.string(),
      /** 가장 낮은 역량에서 다음에 해 볼 일. 세 점수가 같으면 null이다. */
      focus: z
        .object({
          axis: z.enum(['기술', '의도', '인지']),
          action: z.string(),
        })
        .nullable(),
    })
    .nullable(),
  /** 평가가 없는 이유 */
  note: z.string().nullable(),
  href: z.string(),
});
export type PracticeResultCard = z.infer<typeof practiceResultSchema>;

/** 연습을 시작할지 묻는 카드. 누르기 전에는 아무것도 만들지 않는다. */
export const startOfferSchema = z.object({
  problemId: workspaceProblem,
  title: z.string(),
  client: z.string(),
  timeLimitMinutes: z.int().positive().nullable(),
  /** 전에 제출한 문제를 다시 푸는지 */
  isRetry: z.boolean(),
  href: z.string(),
  detailHref: z.string(),
});
export type StartOffer = z.infer<typeof startOfferSchema>;

export const practiceCardSchema = z.object({
  id: workspaceProblem,
  title: z.string(),
  client: z.string(),
  job: z.string(),
  request: z.string(),
  timeLimitMinutes: z.int().positive().nullable(),
  progress: practiceProgressSchema,
  /** close는 조건에 맞는 문제가 없어 대신 보여 주는 가까운 문제다. */
  fit: z.enum(['match', 'close']),
  reason: z.string(),
  /** 사이트에 풀이 환경이 있어 바로 시작할 수 있는지 */
  canStart: z.boolean().default(false),
  href: z.string(),
});
export type PracticeCard = z.infer<typeof practiceCardSchema>;

export const assistantReplySchema = z.object({
  text: z.string(),
  /** 안내할 화면. shouldOpen이면 바로 열고, 아니면 버튼만 보여 준다. */
  page: z
    .object({
      label: z.string(),
      href: z.string(),
      shouldOpen: z.boolean(),
    })
    .nullable(),
  start: startOfferSchema.nullable(),
  results: z.array(practiceResultSchema),
  jobs: z.array(
    z.object({
      url: z.string(),
      company: z.string(),
      title: z.string(),
      role: z.string(),
      stage: z.string(),
      detail: z.string(),
      /** YYYY-MM-DD. 상시 채용이거나 확인하지 못했으면 null이다. */
      startsOn: z.string().nullable(),
      endsOn: z.string().nullable(),
      status: jobStatusSchema,
    }),
  ),
  problems: z.array(practiceCardSchema),
  /** 이어서 할 만한 말. 누르면 그대로 물어본다. */
  followUps: z.array(z.string()).default([]),
});
export type AssistantReply = z.infer<typeof assistantReplySchema>;

const coachAxisSchema = z.enum(['기술', '의도', '인지']);

/** 과제별 최신 상태와 별개로, 반복 제출도 보존한다. 최근 제출부터 정렬한다. */
export const practiceActivitySchema = z.array(
  z.object({
    problemId: z.string(),
    submitted: z.iso.date(),
    scores: writtenGrade.shape.scores.optional(),
  }),
);
export type PracticeActivity = z.infer<typeof practiceActivitySchema>;

/** 연습 코치가 평가를 보고 정한 이번 목표. 평가받은 제출이 없으면 null이다. */
export const coachReplySchema = z.object({
  coach: z
    .object({
      goal: z.string(),
      axis: coachAxisSchema,
      /** 서버가 점수에서 센 사실 */
      fact: z.string(),
      problem: z.object({
        id: workspaceProblem,
        title: z.string(),
        client: z.string(),
        job: z.string(),
        reason: z.string(),
      }),
      action: z.object({ label: z.string(), href: z.string() }),
      /** 권한 문제를 제출했지만 평가를 받지 않아 목표를 확인하지 못했다. */
      isWaiting: z.boolean(),
      /** 마지막 평가로 지난 목표를 확인한 결과 */
      last: z
        .object({
          goal: z.string(),
          /** 해냈거나, 한 번 더 하거나, 두 번 해내지 못해 바꿨다. */
          outcome: z.enum(['achieved', 'kept', 'changed']),
          evidence: z.string().nullable(),
          from: z.int(),
          to: z.int(),
          /** 문제가 다르면 점수를 그대로 비교하기 어렵다. */
          isSameProblem: z.boolean(),
        })
        .nullable(),
      achievedCount: z.int().nonnegative(),
    })
    .nullable(),
});
export type CoachReply = z.infer<typeof coachReplySchema>;
export type Coach = NonNullable<CoachReply['coach']>;

export const greetingRequestSchema = z.strictObject({
  goal: practiceGoalSchema.nullable(),
  /** "다른 문제"를 눌러 넘긴 문제 */
  excluded: z.array(workspaceProblem).max(20),
});
export type GreetingRequest = z.infer<typeof greetingRequestSchema>;

/** 묻지 않아도 도우미가 먼저 건네는 말 */
export const greetingReplySchema = z.object({
  /**
   * resume 풀던 문제, answer 평가 전 질문, review 평가에 맞춘 문제, deadline 공고 일정,
   * goal 준비 목표, ask 직무 묻기, none 더 권할 문제 없음
   */
  kind: z.enum([
    'resume',
    'answer',
    'review',
    'deadline',
    'goal',
    'ask',
    'none',
  ]),
  text: z.string(),
  problem: practiceCardSchema.nullable(),
  /** 사이트에서 바로 시작할 수 있으면 시작 카드, 아니면 link로 안내한다. */
  start: startOfferSchema.nullable(),
  link: z.object({ label: z.string(), href: z.string() }).nullable(),
  /** 고를 수 있는 직무. ask일 때만 있다. */
  jobs: z.array(z.string()),
  canChange: z.boolean(),
});
export type GreetingReply = z.infer<typeof greetingReplySchema>;
