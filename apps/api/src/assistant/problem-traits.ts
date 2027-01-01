import type {
  ProblemDeliverable,
  ProblemJob,
  ProblemTraits,
} from '@project-c/database';
import type { Practice } from './practice-library.js';

/** 직무와 제출 형식을 다르게 부르는 말 */
const JOB_ALIASES: Readonly<Record<ProblemJob, readonly string[]>> = {
  백엔드: ['서버 개발', '서버 개발자', '서버', 'Backend'],
  모바일: ['앱', '앱 개발', '앱 개발자', '안드로이드', 'Android', 'Mobile'],
  디자인: ['디자이너', '프로덕트 디자이너', 'UX 디자이너', 'Designer'],
  'AI 설계': ['AI 엔지니어', '프롬프트 엔지니어'],
  인프라: ['DevOps', '데브옵스', 'SRE', 'AIOps', '인프라 엔지니어'],
  '시스템 설계': ['아키텍처', '아키텍트', 'System Design'],
};
const DELIVERABLE_ALIASES: Readonly<
  Record<ProblemDeliverable, readonly string[]>
> = {
  코드: ['코딩', '구현'],
  문서: ['문서 제출', '설계 문서', '설계서', '코드 없이', '코딩 없이'],
  디자인: ['디자인 시안', '시안'],
};

interface Condition {
  readonly name: string;
  readonly terms: readonly string[];
  readonly isMetBy: (traits: ProblemTraits) => boolean;
}

const normalize = (text: string): string =>
  text.toLowerCase().replace(/[\s·.]/g, '');

function listConditions(practices: readonly Practice[]): readonly Condition[] {
  const tags = new Map(
    practices.flatMap(({ traits }) =>
      (traits?.tags ?? []).map((tag) => [tag.name, tag] as const),
    ),
  );
  return [
    ...[...tags.values()].map(({ name, aliases }): Condition => ({
      name,
      terms: [name, ...aliases].map(normalize),
      isMetBy: (traits) => traits.tags.some((tag) => tag.name === name),
    })),
    ...Object.entries(JOB_ALIASES).map(([job, aliases]): Condition => ({
      name: `${job} 직무`,
      terms: [job, ...aliases].map(normalize),
      isMetBy: (traits) => traits.job === job,
    })),
    ...Object.entries(DELIVERABLE_ALIASES).map(
      ([kind, aliases]): Condition => ({
        name: `${kind} 제출`,
        terms: aliases.map(normalize),
        isMetBy: ({ deliverable }) => deliverable === kind,
      }),
    ),
  ];
}

export interface CheckedCondition {
  /** 모델이 찾은 말 */
  readonly word: string;
  readonly condition: string;
  /** 그 조건을 채우는 문제 */
  readonly problemIds: readonly string[];
}

/**
 * 찾는 말이 가리키는 조건을 알아듣고 어느 문제가 채우는지 확정한다.
 * 짧은 이름은 다른 말의 일부일 수 있어 똑같을 때만 본다. 예: Go와 Google
 */
export function checkConditions(
  practices: readonly Practice[],
  words: readonly string[],
): readonly CheckedCondition[] {
  const tagged = practices.filter(({ traits }) => traits);
  if (tagged.length === 0) {
    return [];
  }
  const conditions = listConditions(tagged);
  return words.flatMap((word) => {
    const searched = normalize(word);
    const exact = conditions.filter(({ terms }) => terms.includes(searched));
    const meant =
      exact.length > 0
        ? exact
        : conditions.filter(({ terms }) =>
            terms.some((term) => term.length >= 3 && searched.includes(term)),
          );
    return meant.map(({ name, isMetBy }) => ({
      word,
      condition: name,
      problemIds: tagged
        .filter(({ traits }) => traits && isMetBy(traits))
        .map(({ id }) => id),
    }));
  });
}

/** 모델에게 보여 줄 조건. 원문이 없어도 언어와 제출 형식을 알 수 있다. */
export function describeTraits({
  job,
  deliverable,
  tags,
}: ProblemTraits): object {
  const named = (kind: 'language' | 'topic'): string[] =>
    tags.filter((tag) => tag.kind === kind).map(({ name }) => name);
  return {
    jobGroup: job,
    deliverable,
    languages: named('language'),
    topics: named('topic'),
  };
}
