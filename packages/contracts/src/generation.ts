import { z } from 'zod';
export const assessmentType = z.enum([
  'knowledge',
  'application',
  'professional',
]);
export type AssessmentType = z.infer<typeof assessmentType>;
export const generationKinds = {
  auto: '자동 선택',
  policy: '규정 판정',
  trend: '성과 지표',
  audit: '중복·누락 검증',
  plan: '일정 조율',
  stock: '동시성 구현',
  retry: '중복 요청 구현',
  incident: '장애 분석',
  project: '자유 실무 과제',
} as const;
const level = z.enum(['초급', '중급', '고급']);
const line = z.string().trim().min(2).max(2200);
const triple = z.array(line).length(3);
const changes = z.strictObject({
  title: line.max(60),
  background: line.max(1000),
  questions: triple,
  submission: line,
  materials: z.string().max(6500),
  requirements: z.string().max(2200),
  example: line,
  interview: triple,
  rubric: triple,
});
// 삭제 확인창을 연 시점과 서버 상태가 같을 때만 삭제할 수 있다.
export const generationDeleteState = z.enum([
  'HOLD',
  'FAILED',
  'PASSED',
  'UPLOAD_FAILED',
  'PUBLISHED',
]);
export const generationAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('delete'),
    key: z.uuid(),
    id: z.uuid(),
    state: generationDeleteState,
  }),
  z.strictObject({
    action: z.literal('create'),
    key: z.uuid(),
    prompt: z.string().trim().min(2).max(7000),
    level,
    kind: z.enum(Object.keys(generationKinds)),
    assessment: assessmentType.optional(),
    ids: z.array(z.uuid()).max(3),
  }),
  z.strictObject({
    action: z.literal('revise'),
    key: z.uuid(),
    id: z.uuid(),
    changes,
  }),
  z.strictObject({ action: z.literal('repair'), key: z.uuid(), id: z.uuid() }),
  z.strictObject({ action: z.literal('publish'), key: z.uuid(), id: z.uuid() }),
  z.strictObject({ action: z.literal('retry'), key: z.uuid(), id: z.uuid() }),
  z.strictObject({
    action: z.literal('settings'),
    key: z.uuid(),
    revision: z.int(),
    automatic: z.boolean(),
    publishing: z.boolean(),
    stopped: z.boolean(),
  }),
]);
export type GenerationAction = z.infer<typeof generationAction>;
export const generationHeading = z.object({
  manageable: z.boolean().optional(),
  canInspect: z.boolean().optional(),
  previewSource: z.enum(['raon', 'example']).optional(),
  previewStage: z.enum(['select', 'generate', 'check', 'review']).optional(),
  assessment: assessmentType.nullish(),
  id: z.uuid(),
  title: z.string(),
  state: z.string(),
  revision: z.number(),
  error: z.string().nullable(),
  published: z.string().nullable(),
  created: z.string(),
});
export const generationCatalogQuery = z.object({
  view: z.enum(['all', 'draft', 'public']).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  q: z.string().trim().max(120).default(''),
  assessment: z
    .enum(['all', 'knowledge', 'application', 'professional', 'other'])
    .default('all'),
});
export type GenerationCatalogQuery = z.infer<typeof generationCatalogQuery>;
export const generationPageSize = 15;
export const generationDashboard = z.object({
  catalog: z
    .object({
      all: z.int().nonnegative(),
      draft: z.int().nonnegative(),
      public: z.int().nonnegative(),
      total: z.int().nonnegative(),
      page: z.int().positive(),
      pageSize: z.int().positive(),
    })
    .optional(),
  health: z.object({
    preview: z.boolean().optional(),
    localRaon: z.boolean().optional(),
    trialRaon: z.boolean().optional(),
    assessmentReady: z.boolean().optional(),
    repairReady: z.boolean().optional(),
    reviewRecoveryReady: z.boolean().optional(),
    online: z.boolean(),
    fault: z.string().nullable(),
    indexed: z.number(),
    revision: z.number(),
    automatic: z.boolean(),
    publishing: z.boolean(),
    stopped: z.boolean(),
    validated: z.array(z.string()),
    calls: z.number(),
    limit: z.number(),
  }),
  sources: z.array(
    z.object({
      version: z.uuid(),
      title: z.string(),
      state: z.string(),
      points: z.number(),
      report: z.object({
        observations: z.array(
          z.object({ name: z.string(), max: z.number(), score: z.number() }),
        ),
      }),
    }),
  ),
  jobs: z.array(generationHeading),
});
export type GenerationDashboard = z.infer<typeof generationDashboard>;
export const generationDetail = generationHeading.extend({
  canRepair: z.boolean().optional(),
  recoverReview: z.boolean().optional(),
  repairs: z
    .array(
      z.object({
        round: z.int().min(1).max(2),
        cause: z.string().max(600),
        evidence: z.string().max(600),
        plan: z.string().max(600),
        outcome: z.enum(['CHECKING', 'PASSED', 'HOLD', 'INTERRUPTED']),
      }),
    )
    .max(2)
    .optional(),
  attachments: z
    .array(
      z.object({
        path: z.enum([
          'brief.pdf',
          'evidence.png',
          'ledger.xlsx',
          'events.txt',
        ]),
        body: z.base64().max(250000),
      }),
    )
    .max(4)
    .optional(),
  prompt: z.string(),
  parent: z.uuid().nullable(),
  draft: z
    .object({
      kind: z.string(),
      assessment: assessmentType.optional(),
      candidate: z.object({
        title: z.string(),
        answerFormat: z.enum(['id-list-v1', 'decision-v1']).optional(),
        background: z.string(),
        minutes: z.number(),
        level,
        rules: z.array(z.string()),
        questions: triple,
        submission: z.string(),
        materials: z.string(),
        columns: z.array(z.string()),
        rows: z.array(z.array(z.union([z.number(), z.string()]))),
      }),
      instructor: z.object({
        example: z.string(),
        answer: z.record(z.string(), z.unknown()),
        interview: triple,
        rubric: z
          .array(z.tuple([z.string(), z.number(), z.string()]))
          .length(3),
      }),
      trace: z.array(z.object({ name: z.string() })),
    })
    .nullable(),
  report: z
    .object({
      issues: z.array(z.string()),
      duplicate: z.object({
        status: z.string(),
        matches: z.array(
          z.object({
            id: z.string(),
            score: z.number(),
            reason: z.string(),
            common: z.string().optional(),
            shared: z.array(z.string()),
          }),
        ),
      }),
      review: z
        .object({ explanation: z.string(), issues: z.array(z.string()) })
        .nullable(),
    })
    .nullable(),
});
export type GenerationDetail = z.infer<typeof generationDetail>;

// 관리자 미리보기와 실제 응시는 같은 변환기를 쓰되, 응시자에게 공개할 필드만 선택한다.
const candidate = generationDetail.shape.draft.unwrap().shape.candidate.pick({
  title: true,
  answerFormat: true,
  background: true,
  minutes: true,
  rules: true,
  questions: true,
  submission: true,
  materials: true,
});
const sheetSource = z.object({
  id: z.uuid(),
  assessment: assessmentType.nullish(),
  draft: z.object({ assessment: assessmentType.optional(), candidate }),
  attachments: generationDetail.shape.attachments,
});
// 지문 전체와 달리 선택지는 한 글자(숫자, 단계 코드)일 수 있다.
const answerLine = z.string().trim().min(1).max(2200);
export const assessmentSheet = candidate.extend({
  id: z.uuid(),
  assessment: assessmentType,
  questions: z
    .array(
      z.object({
        prompt: answerLine,
        choices: z.array(answerLine).max(4),
      }),
    )
    .length(3),
  files: generationDetail.shape.attachments.unwrap(),
});
export type AssessmentSheet = z.infer<typeof assessmentSheet>;

// 입력 중에는 형식만 안내한다. 원본 자료에서 계산한 정답은 제출 후에만 비교한다.
export function idAnswerIssue(value: string, multiple: boolean) {
  if (!value.trim()) return '';
  const input = value.trim();
  if (!multiple)
    return /^[A-Z]$/.test(input) ? '' : '대문자 ID 한 개만 입력하세요. 예시 X';
  if (!/^[A-Z](,[A-Z])*$/.test(input))
    return '대문자 ID 사이에 공백 없이 쉼표를 넣으세요. 예시 X,Z';
  const ids = input.split(',');
  if (new Set(ids).size !== ids.length) return '같은 ID는 한 번만 입력하세요.';
  if (ids.join() !== ids.sort().join())
    return 'ID를 알파벳 오름차순으로 입력하세요.';
  return '';
}
export const workspaceAssessment = z.object({
  assessmentType: assessmentType.nullable(),
  sheet: assessmentSheet.nullable(),
});
export type WorkspaceAssessment = z.infer<typeof workspaceAssessment>;

// 브라우저 시험은 지정된 답안 텍스트만 저장하고, 첨부는 서버가 보유한 자료 경로로 참조한다.
export const browserAnswers = z.strictObject({
  revision: z.string().regex(/^[0-9a-f]{64}$/),
  files: z
    .array(
      z.strictObject({
        path: z.string().max(32),
        text: z
          .string()
          .max(40000)
          .refine((value) => !value.includes('\0')),
      }),
    )
    .min(1)
    .max(2),
});
export type BrowserAnswers = z.infer<typeof browserAnswers>;
export const browserChatInput = z.strictObject({
  retryOf: z.uuid().optional(),
  question: z.string().trim().min(1).max(8000),
  files: z
    .array(generationDetail.shape.attachments.unwrap().element.shape.path)
    .max(4),
  index: z.int().min(0).max(2),
});
export type BrowserChatInput = z.infer<typeof browserChatInput>;

const assistantQuota = z.object({
  limit: z.int().positive(),
  remaining: z.int().nonnegative(),
  cooldownMs: z.int().nonnegative(),
});
export const browserAssistantReply = assistantQuota.extend({
  answer: z.string(),
});
export type BrowserAssistantReply = z.infer<typeof browserAssistantReply>;
export const browserAssistantStatus = assistantQuota.extend({
  pending: z.boolean(),
  attachmentLimit: z.int().positive(),
  attachmentTokens: z.record(z.string(), z.int().nonnegative()),
  history: z
    .array(
      z.object({
        question: z.string(),
        answer: z.string(),
        index: z.int().min(0).max(2),
        files: z.array(z.string()),
      }),
    )
    .max(10),
});
export type BrowserAssistantStatus = z.infer<typeof browserAssistantStatus>;

export const choiceMarks = '①②③④';

function readQuestion(
  raw: string,
  multipleChoice: boolean,
): AssessmentSheet['questions'][number] {
  if (!multipleChoice) return { prompt: raw.trim(), choices: [] };
  const [prompt, ...parts] = raw.trim().split(/\r?\n[ \t]*(?=[①②③④])/u);
  if (
    !prompt ||
    parts.length !== choiceMarks.length ||
    parts.some(
      (part, i) => !part.startsWith(choiceMarks[i]) || !part.slice(1).trim(),
    )
  ) {
    throw new Error('객관식 보기 네 개를 확인해 주세요.');
  }
  return {
    prompt: prompt.trim(),
    choices: parts.map((part) => part.slice(1).trim()),
  };
}

export function toAssessmentSheet(detail: unknown): AssessmentSheet {
  const {
    draft,
    id,
    attachments,
    assessment: selected,
  } = sheetSource.parse(detail);
  const assessment = selected ?? draft.assessment;
  if (!assessment || (draft.assessment && draft.assessment !== assessment))
    throw new Error('평가 유형을 확인해 주세요.');
  return {
    ...draft.candidate,
    id,
    assessment,
    files: attachments ?? [],
    questions: draft.candidate.questions.map((raw, i) =>
      readQuestion(
        raw,
        assessment === 'knowledge' || (assessment === 'application' && i === 0),
      ),
    ),
  };
}
