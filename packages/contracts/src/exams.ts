import { z } from 'zod';
import { examToolsSchema, SKILLS } from './assessment.js';

const dateSchema = z.iso.date();
const dateTimeSchema = z.iso.datetime();

/** 시험 하나에 초대할 수 있는 지원자 수. 응시 현황판 하나가 이만큼까지 함께 본다. */
export const MAX_EXAM_INVITES = 1000;

export const inviteStateSchema = z.enum([
  'not-started',
  'in-progress',
  'completed',
]);
export type InviteState = z.infer<typeof inviteStateSchema>;

/** 응시 링크를 연 사람에게 보여 주는 시험. 링크를 아는 사람은 로그인하지 않아도 본다. */
export const examInviteSchema = z.object({
  token: z.string(),
  applicantName: z.string(),
  company: z.string(),
  /** 시험에 관해 물어볼 채용 담당자의 연락처 */
  contact: z.string(),
  examName: z.string(),
  problemId: z.string(),
  timeLimitMinutes: z.int().positive(),
  isProctored: z.boolean(),
  tools: examToolsSchema.optional(),
  /** 시작할 수 있는 첫날과 마지막 날. 한국 날짜다. */
  startsOn: dateSchema,
  endsOn: dateSchema,
  retentionDays: z.int().positive(),
  state: inviteStateSchema,
  finishedAt: dateTimeSchema.nullable(),
  /** 이 초대로 응시할 계정이 정해졌는지. 로그인하지 않았으면 mine은 나오지 않는다. */
  owner: z.enum(['none', 'mine', 'other']),
  /** 지금의 안내 문구에 필요한 항목을 모두 동의했는지. 본인이 아니면 false다. */
  hasConsented: z.boolean(),
  /** 동의를 철회해 기록을 지웠는지. 본인이 아니면 false다. */
  hasWithdrawn: z.boolean(),
  /** 응답을 만든 때의 한국 날짜 */
  today: dateSchema,
});
export type ExamInvite = z.infer<typeof examInviteSchema>;

/** 응시 기록 안내의 문구를 바꾸면 이 값도 바꾼다. 바꾸면 다시 동의를 받는다. */
export const CONSENT_NOTICE_VERSION = '2026-12-29-2';

export const consentKindSchema = z.enum([
  'records',
  'recording',
  'photos',
  'face-match',
  'desk',
]);
export type ConsentKind = z.infer<typeof consentKindSchema>;

/** 얼굴 비교는 민감정보를 다뤄 사진과 따로 동의받는다. 감독하는 시험은 모두, 감독하지 않는 시험은 응시 기록에만 동의하면 된다. */
export function getRequiredConsents(
  isProctored: boolean,
): readonly ConsentKind[] {
  return isProctored ? consentKindSchema.options : ['records'];
}

/** 기업 시험의 풀이 화면이 초안과 답을 저장하는 이름. 뒤에 문제 ID가 붙는다. */
export const EXAM_DRAFT_KEY_PREFIX = 'project-c:solver:exam:';

export const claimInviteSchema = z.object({
  consents: z
    .array(consentKindSchema)
    .min(1)
    .max(consentKindSchema.options.length),
  /** 응시자가 읽은 안내의 버전. 그사이에 문구가 바뀌었으면 409로 거절한다. */
  noticeVersion: z.string().max(40),
});
export type ClaimInvite = z.infer<typeof claimInviteSchema>;

const skill = z.enum(SKILLS);
export const examReportSchema = z.object({
  rubricVersion: z.int(),
  tool: z.string(),
  criteria: z.record(
    skill,
    z.array(
      z.object({
        name: z.string(),
        points: z.number(),
        maxPoints: z.number(),
        kind: z.enum([
          '고객에게 한 질문',
          '입력한 요청',
          '실행한 명령',
          '자료를 연 기록',
          '채점 실행',
          '제출 후 답변',
        ]),
        minutes: z.number().nullable(),
        text: z.string(),
        explanation: z.string(),
        recordId: z.string(),
      }),
    ),
  ),
  conditions: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      result: z.enum(['asked', 'discovered', 'missed']),
      explanation: z.string(),
    }),
  ),
  records: z.array(
    z.object({
      id: z.string(),
      time: z.string(),
      kind: z.enum([
        'question',
        'instruction',
        'file-change',
        'command',
        'unrecorded',
        'submission',
        'answers',
      ]),
      text: z.string(),
      note: z.string().optional(),
      skill: skill.optional(),
    }),
  ),
});
export type ExamReport = z.infer<typeof examReportSchema>;
export const examApplicantSchema = z.object({
  report: examReportSchema.optional(),
  id: z.uuid(),
  name: z.string(),
  inviteToken: z.string(),
  state: inviteStateSchema,
  /** 지원자가 동의를 철회해 기록을 지웠는지 */
  hasWithdrawn: z.boolean(),
  /** 마친 날. 한국 날짜다. */
  finishedOn: dateSchema.nullable(),
  usedMinutes: z.int().nonnegative().nullable(),
});
export type ExamApplicantRecord = z.infer<typeof examApplicantSchema>;

/** 이 평가를 연결한 채용 공고. 공고에서 들어온 담당자를 그 공고로 돌려보낼 때 쓴다. */
const examOpeningSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  title: z.string(),
});
export type ExamOpening = z.infer<typeof examOpeningSchema>;

export const companyExamSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  problemId: z.string(),
  problemTitle: z.string(),
  timeLimitMinutes: z.int().positive(),
  isProctored: z.boolean(),
  startsOn: dateSchema,
  endsOn: dateSchema,
  weights: z.record(z.string(), z.number()),
  /** 채용 공고에 연결하지 않았으면 null이다. */
  opening: examOpeningSchema.nullable().default(null),
  applicants: z.array(examApplicantSchema),
});
export type CompanyExamRecord = z.infer<typeof companyExamSchema>;

/** 담당자가 속한 기업과 그 기업의 시험 */
export const companyExamsSchema = z.object({
  organizations: z.array(z.object({ id: z.uuid(), name: z.string() })),
  exams: z.array(companyExamSchema),
  /** 응답을 만든 때의 한국 날짜 */
  today: dateSchema,
});
export type CompanyExams = z.infer<typeof companyExamsSchema>;
