import { z } from 'zod';
import scheduling from './materials/toss-scheduling.v2.json' with { type: 'json' };

// 이미 공개된 Sphinx 편집본의 판별 스냅샷. 외부 사이트나 비공개 DB 원문을 읽지 않는다.
export const practiceMaterials = [
  { id: 'toss-scheduling', number: 2, brief: scheduling },
] as const;

export type PracticeMaterial = (typeof practiceMaterials)[number];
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
    }),
});
export type DesignSubmission = z.infer<typeof designSubmission>;
export function designForm(material: PracticeMaterial) {
  const { sections, submissionLinks } = material.brief;
  return {
    questions: sections.flatMap((s) => (s.collectAnswers ? s.items : [])),
    link: submissionLinks[0],
    criteria: sections.at(-1)?.items ?? [],
  };
}
export function checkDesignSubmission(
  material: PracticeMaterial,
  data: DesignSubmission,
) {
  const { questions, link } = designForm(material);
  const parsed = designSubmission.safeParse(data);
  if (!parsed.success || parsed.data.answers.length !== questions.length)
    return '모든 답변과 결과물 링크를 확인해 주세요.';
  const host = new URL(parsed.data.url).hostname.replace(/\.+$/, '');
  if (link.excludedHosts.some((h) => host === h || host.endsWith('.' + h)))
    return '구글 드라이브 링크는 제출할 수 없어요.';
  return '';
}
