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
export function designForm(material: PracticeMaterial) {
  const { sections, submissionLinks } = material.brief;
  const fields = sections.filter((s) => s.collectAnswers);
  const explicit = fields.flatMap((s) => s.items);
  const questions = explicit.length ? explicit : [writtenPrompt];
  const optional = fields
    .filter(
      (s) => typeof s.collectAnswers === 'object' && s.collectAnswers.optional,
    )
    .flatMap((s) => s.items).length;
  return {
    questions,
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
