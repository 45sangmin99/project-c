import { z } from 'zod';
import scheduling from './materials/toss-scheduling.v2.json' with { type: 'json' };
import wishket from './materials/wishket-unicommerce.v2.json' with { type: 'json' };
import openSurvey from './materials/opensurvey-list.v2.json' with { type: 'json' };
import artinus from './materials/artinus-ocr.v2.json' with { type: 'json' };
import postmath from './materials/postmath-meetup.v2.json' with { type: 'json' };
import babyBilly from './materials/babybilly-service.v2.json' with { type: 'json' };
import documents from './materials/officeagent-documents.v2.json' with { type: 'json' };
import migration from './materials/officeagent-migration.v2.json' with { type: 'json' };
import supalead from './materials/supalead-tracking.v2.json' with { type: 'json' };
import allra from './materials/allra-basket.v2.json' with { type: 'json' };

export interface PracticeMaterial {
  readonly id: string;
  readonly number: number;
  readonly kind: 'design' | 'files' | 'repository' | 'brief';
  readonly brief: {
    title: string;
    client: string;
    job: string;
    request: string;
    sourceUrl: string;
    sections: {
      title: string;
      intro?: string;
      items: string[];
      collectAnswers?: boolean | { format: string; optional?: boolean };
    }[];
    submissionLinks?: { label: string; excludedHosts?: string[] }[];
    acceptFiles?: boolean;
    deliverables?: { label: string; paths: string[]; exclude?: string[] }[];
  };
}

// 공개된 Sphinx 편집본만 고정한다. 원문 다운로드 설정과 비공개 자료는 포함하지 않는다.
export const practiceMaterials: readonly PracticeMaterial[] = [
  { id: 'toss-scheduling', number: 2, brief: scheduling, kind: 'design' },
  { id: 'wishket-unicommerce', number: 2, brief: wishket, kind: 'brief' },
  { id: 'opensurvey-list', number: 2, brief: openSurvey, kind: 'files' },
  { id: 'artinus-ocr', number: 2, brief: artinus, kind: 'repository' },
  { id: 'postmath-meetup', number: 2, brief: postmath, kind: 'repository' },
  { id: 'babybilly-service', number: 2, brief: babyBilly, kind: 'repository' },
  { id: 'officeagent-documents', number: 2, brief: documents, kind: 'files' },
  { id: 'officeagent-migration', number: 2, brief: migration, kind: 'files' },
  { id: 'supalead-tracking', number: 2, brief: supalead, kind: 'files' },
  { id: 'allra-basket', number: 2, brief: allra, kind: 'files' },
];

export const writtenPrompt =
  '핵심 기능 하나를 골라 어떻게 구현했는지 설명해 주세요. 어떤 값을 확인하고, 조건에 따라 결과가 어떻게 달라지나요?';
export function practiceMaterial(id: string, number: number) {
  return practiceMaterials.find((m) => m.id === id && m.number === number);
}

export const designSubmission = z.strictObject({
  answers: z.array(z.string().trim().min(1).max(4000)).min(1).max(20),
  url: z
    .string()
    .trim()
    .max(4096)
    .url({ protocol: /^https?$/ })
    .refine((value) => {
      const url = URL.parse(value);
      return (
        /^https?:\/\//i.test(value) && !!url && !url.username && !url.password
      );
    })
    .optional(),
});
export type DesignSubmission = z.infer<typeof designSubmission>;
// 출제한 자료의 해시와 별개로 제출 단계에서 묻는 질문을 문제·판별로 관리한다.
const interviews: Readonly<Record<string, readonly string[]>> = {
  'opensurvey-list@2': [
    '1. 오베이는 바로 응답하지만 제휴사는 끝내 응답하지 않습니다. 제출한 코드에서 GET /surveys는 언제 어떤 결과를 돌려주나요? 정상 응답 때와 달라지는 분기나 함수 이름을 짚어 주세요.',
    '2. 오베이 설문의 보상은 100원과 300원, 제휴 설문은 200원입니다. 보상이 높은 순으로 두 개씩 조회하면 첫 페이지에는 무엇이 나오나요? 코드에서 두 목록을 합치고 정렬하고 페이지를 나누는 순서로 설명해 주세요.',
    '3. 두 원본에 id가 같은 설문이 하나씩 있고, 제휴 설문만 종료됐습니다. 참여 가능한 설문을 다시 조회할 때 무엇이 남아야 하나요? 변경 전후에 어떤 값으로 두 설문을 구별하고 결과를 검증하겠어요?',
    '4. 제휴사 지연에 대응하려고 검토했지만 채택하지 않은 방법은 무엇인가요? 지금 구현보다 그 방법이 유리해지는 상황과, 선택을 바꿀 때 비교할 수치를 하나 적어 주세요.',
  ],
};

export function designForm(material: PracticeMaterial) {
  const { sections, submissionLinks } = material.brief;
  const fields = sections.filter((s) => s.collectAnswers);
  const explicit = fields.flatMap((s) => s.items);
  const interview =
    !explicit.length && interviews[material.id + '@' + material.number];
  const questions = explicit.length
    ? explicit
    : interview
      ? [...interview]
      : [writtenPrompt];
  const optional = fields
    .filter(
      (s) => typeof s.collectAnswers === 'object' && s.collectAnswers.optional,
    )
    .flatMap((s) => s.items).length;
  return {
    questions,
    interview: Boolean(interview),
    required: questions.length - optional,
    link: submissionLinks?.[0],
    criteria: material.kind === 'design' ? sections.at(-1)?.items : undefined,
  };
}
export function checkDesignSubmission(
  material: PracticeMaterial,
  data: DesignSubmission,
) {
  const { questions, required, link } = designForm(material);
  const parsed = designSubmission.safeParse(data);
  if (
    !parsed.success ||
    parsed.data.answers.length < required ||
    parsed.data.answers.length > questions.length
  )
    return '필수 답변을 확인해 주세요.';
  const url = parsed.data.url;
  if (!link) return url ? '이 문제는 링크를 제출하지 않습니다.' : '';
  if (!url) return '결과물 링크를 확인해 주세요.';
  const host = new URL(url).hostname.replace(/\.+$/, '');
  if (link.excludedHosts?.some((h) => host === h || host.endsWith('.' + h)))
    return '구글 드라이브 링크는 제출할 수 없어요.';
  return '';
}
