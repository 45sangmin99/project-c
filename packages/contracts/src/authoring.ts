import { z } from 'zod';
import { workspaceStaffList } from './workspaces.js';

const dateTimeSchema = z.iso.datetime();

export const PROBLEM_TIME_LIMITS = [60, 90, 120, 180] as const;
export const MAX_CONDITIONS = 20;
export const MAX_STARTER_FILES = 20;
export const MAX_HIDDEN_FILES = 30;
/** 입력 칸마다 적을 수 있는 글자 수 */
export const PROBLEM_TEXT_LIMITS = {
  title: 60,
  client: 40,
  scene: 1000,
  request: 1000,
  topic: 100,
  answer: 500,
} as const;

const conditionSchema = z.object({
  /** 문제 안에서 겹치지 않는 번호 */
  id: z.int().positive(),
  topic: z.string().max(PROBLEM_TEXT_LIMITS.topic),
  answer: z.string().max(PROBLEM_TEXT_LIMITS.answer),
  /** 이 조건을 아는 담당자. 넣지 않으면 첫 담당자가 답한다. */
  person: z.string().max(40).optional(),
});

/** 이전 임시 원고의 이름과 설명도 계속 읽는다. 공개 신청 시 서버에서 파일을 대조한다. */
const starterFileSchema = z.object({
  uploadId: z.uuid().optional(),
  size: z.int().positive().optional(),
  path: z.string().min(1).max(300),
  description: z.string().max(200),
});

const hiddenFileSchema = starterFileSchema.extend({
  kind: z.enum(['data', 'correct', 'wrong']),
});

/** 출제하는 문제. 덜 적었어도 임시 저장할 수 있다. */
export const allowedModelsSchema = z
  .array(z.string().regex(/^[\w.:/@-]{1,160}$/))
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length);
export const problemContentSchema = z.object({
  allowedModels: allowedModelsSchema.optional(),
  title: z.string().max(PROBLEM_TEXT_LIMITS.title),
  client: z.string().max(PROBLEM_TEXT_LIMITS.client),
  scene: z.string().max(PROBLEM_TEXT_LIMITS.scene),
  request: z.string().max(PROBLEM_TEXT_LIMITS.request),
  timeLimitMinutes: z.literal(PROBLEM_TIME_LIMITS).nullable(),
  difficulty: z.enum(['쉬움', '보통', '어려움']).nullable(),
  conditions: z
    .array(conditionSchema)
    .max(MAX_CONDITIONS)
    .refine(
      (items) => new Set(items.map(({ id }) => id)).size === items.length,
    ),
  /** 담당자가 여럿이거나 없는 문제에만 넣는다. 없으면 담당자 한 명이다. */
  staff: workspaceStaffList.optional(),
  starterFiles: z.array(starterFileSchema).max(MAX_STARTER_FILES),
  hiddenFiles: z.array(hiddenFileSchema).max(MAX_HIDDEN_FILES),
});
export type ProblemContentRecord = z.infer<typeof problemContentSchema>;

/** 어떤 질문에도 걸릴 수 있어 관련 주제로 쓰기에 넓은 말 */
const BROAD_TOPICS = ['규칙', '조건', '내용', '정보', '기타', '전체', '모두'];

/** 관련 주제에 넓은 말이 있으면 그 말을 돌려준다. */
export function findBroadTopicWord(topic: string): string | undefined {
  return topic
    .split(',')
    .map((part) => part.trim())
    .find((part) => BROAD_TOPICS.includes(part));
}

/** 공개를 신청할 수 있는지. 빈 항목이 없고 관련 주제가 넓지 않아야 한다. 채점기와 AI 고객은 아직 실행하지 않는다. */
export function canRequestPublish(content: ProblemContentRecord): boolean {
  const { title, client, scene, request, conditions, hiddenFiles, staff } =
    content;
  return (
    [title, client, scene, request].every(isFilled) &&
    content.timeLimitMinutes !== null &&
    content.difficulty !== null &&
    // 질문할 사람이 없는 문제에는 물어서 알아낼 조건도 없다.
    (staff?.length === 0 ? conditions.length === 0 : conditions.length > 0) &&
    conditions.every(
      ({ topic, answer, person }) =>
        (person === undefined || staff?.some(({ id }) => id === person)) &&
        isFilled(topic) &&
        isFilled(answer) &&
        findBroadTopicWord(topic) === undefined,
    ) &&
    hiddenFileSchema.shape.kind.options.every((kind) =>
      hiddenFiles.some((file) => file.kind === kind),
    )
  );
}

function isFilled(text: string): boolean {
  return text.trim() !== '';
}

/** 관리자가 고쳐 달라고 고를 수 있는 항목 */
export interface ReviewPlace {
  readonly place: string;
  readonly label: string;
  /** 지금 그 항목에 적혀 있는 내용 */
  readonly text: string;
}

/** 화면에 나오는 순서로 돌려준다. */
export function listReviewPlaces(
  content: ProblemContentRecord,
): readonly ReviewPlace[] {
  const { timeLimitMinutes, difficulty, starterFiles, hiddenFiles } = content;
  const listPaths = (files: readonly { readonly path: string }[]): string =>
    files.map(({ path }) => path).join(', ') || '파일 없음';
  return [
    { place: 'title', label: '문제 이름', text: content.title },
    { place: 'client', label: '고객', text: content.client },
    { place: 'scene', label: '상황', text: content.scene },
    { place: 'request', label: '의뢰', text: content.request },
    {
      place: 'time-limit',
      label: '제한 시간',
      text: timeLimitMinutes === null ? '없음' : `${timeLimitMinutes}분`,
    },
    { place: 'difficulty', label: '난이도', text: difficulty ?? '없음' },
    ...content.conditions.map(({ id, topic, answer }, index) => ({
      place: `condition-${id}`,
      label: `조건 ${index + 1}`,
      text: `${topic}: ${answer}`,
    })),
    {
      place: 'starter-files',
      label: '시작 파일',
      text: listPaths(starterFiles),
    },
    {
      place: 'hidden-files',
      label: '숨긴 데이터와 예시',
      text: listPaths(hiddenFiles),
    },
  ];
}

/** 관리자가 항목 하나에 고쳐 달라고 적은 것 */
export const reviewNoteSchema = z.object({
  place: z.string(),
  label: z.string(),
  /** 돌려보낼 때 그 항목에 적혀 있던 내용 */
  text: z.string(),
  ask: z.string(),
});
export type ReviewNote = z.infer<typeof reviewNoteSchema>;

const authoredProblemBaseSchema = z.object({
  id: z.uuid(),
  content: problemContentSchema,
});

const draftSchema = authoredProblemBaseSchema.extend({
  state: z.literal('draft'),
  savedAt: dateTimeSchema,
});
const waitingSchema = authoredProblemBaseSchema.extend({
  state: z.literal('waiting'),
  requestedAt: dateTimeSchema,
});
const returnedSchema = authoredProblemBaseSchema.extend({
  state: z.literal('returned'),
  returnedAt: dateTimeSchema,
  /** 돌려받은 뒤에 고쳐서 저장했는지 */
  hasEdits: z.boolean(),
  notes: z.array(reviewNoteSchema),
});
const approvedSchema = authoredProblemBaseSchema.extend({
  state: z.literal('approved'),
  approvedAt: dateTimeSchema,
});

export const authoredProblemSchema = z.discriminatedUnion('state', [
  draftSchema,
  waitingSchema,
  returnedSchema,
  approvedSchema,
]);
export type AuthoredProblemRecord = z.infer<typeof authoredProblemSchema>;

export const authoredProblemsSchema = z.object({
  problems: z.array(authoredProblemSchema),
});
export type AuthoredProblems = z.infer<typeof authoredProblemsSchema>;

/** 새로 만든 행의 ID */
export const createdSchema = z.object({ id: z.uuid() });
export type Created = z.infer<typeof createdSchema>;
