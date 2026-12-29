import { z } from 'zod';

const word = z.string().trim().min(1).max(60);
export const recordFilterSchema = z.strictObject({
  // 하나의 묶음 안은 동의어, 묶음끼리는 모두 충족해야 한다.
  terms: z.array(z.array(word).min(1).max(5)).max(6),
  exclude: z.array(word).max(12).optional(),
  evidence: z.enum(['measured', 'change']).optional(),
  performed: z.boolean().optional(),
});
export type RecordFilter = z.infer<typeof recordFilterSchema>;
export const applicantSearchSchema = z.strictObject({
  filter: recordFilterSchema.refine(
    (f) => f.terms.length > 0 || !!f.exclude?.length || !!f.evidence,
  ),
  after: z.uuid().optional(),
});
export const applicantMatchesSchema = z.strictObject({
  matches: z.array(z.uuid()).max(1000),
  missing: z.array(z.uuid()).max(1000),
  next: z.uuid().nullable(),
});
export type ApplicantSearch = z.infer<typeof applicantSearchSchema>;
export type ApplicantMatches = z.infer<typeof applicantMatchesSchema>;

const sectionSchema = z.object({
  label: z.string().nullish(),
  body: z.string(),
});
const profileSchema = z.object({ rows: z.array(sectionSchema) });
export function applicationSections(
  profile: unknown,
  applicationText?: string | null,
): string[] {
  const sections = profileSchema.safeParse(profile);
  const lines = sections.success
    ? sections.data.rows.map((row) =>
        [row.label, row.body].filter(Boolean).join(' · '),
      )
    : [];
  if (applicationText?.trim())
    lines.push(...applicationText.trim().split(/\n+/));
  return lines.filter((line) => line.trim().length > 0);
}
const AMOUNT =
  /\d[\d,.]*\s*(?:만|천|억)?\s*(?:%|퍼센트|건|배(?!포)|초|ms|분(?!기)|시간|원|회|명|곳|개|장|점|(?:일|주)(?=\s*(?:에서|단축|절감|감소|소요)))/i;
const CHANGE =
  /\d[\d,.]*\s*(?:%|퍼센트|건|배|초|ms|분|시간|원|회|명|곳|개|일|주|점)\s*(?:에서|→|->|대비|였던).{0,35}?\d[\d,.]*\s*(?:%|퍼센트|건|배|초|ms|분|시간|원|회|명|곳|개|일|주|점)|\d[\d,.]*\s*(?:%|퍼센트|건|배|초|ms|분|시간|원|회|명|일|점)(?:가량|만큼|이나|나|를|을|씩|p)?\s*(?:절감|줄[였이]|증가|단축|개선|향상|감소|낮췄|높였|줄었|올렸)/i;
function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
}
function includesTerm(value: string, term: string): boolean {
  if (!term) return false;
  if (!/[a-z0-9]/.test(term))
    return value.replaceAll(' ', '').includes(term.replaceAll(' ', ''));
  for (
    let at = value.indexOf(term);
    at >= 0;
    at = value.indexOf(term, at + 1)
  ) {
    const end = at + term.length;
    if (/[a-z0-9]/.test(term[0]) && /[a-z0-9]/.test(value[at - 1] ?? ''))
      continue;
    if (/[a-z0-9]/.test(term.at(-1) ?? '') && /[a-z0-9]/.test(value[end] ?? ''))
      continue;
    return true;
  }
  return false;
}

// 실행을 확인하는 검색에서는 계획과 미수행 문장을 근거로 쓰지 않는다.
// 다른 문장에서 실제로 한 일까지 제외하지 않도록 문장 단위로 구분한다.
function performedLines(lines: readonly string[]): string[] {
  return lines
    .flatMap((line) => line.split(/(?<=[.!?。])\s+|\n+/))
    .filter(
      (sentence) =>
        !!sentence.trim() &&
        !/(?:하지|치|보지|한\s*적이|해본\s*적이|한\s*경험이)\s*(?:않|못|없)|(?:실행|실시|수행|테스트|검증|사용)\s*(?:못|안\s*했|하지\s*않|하지\s*못|안\s*함)|미(?:실행|수행|검증|실시)|경험(?:은|이)?\s*없|(?:할|해볼|도입)\s*(?:계획|예정)|하고\s*싶|해\s*보고\s*싶/.test(
          sentence,
        ),
    );
}

export interface RecordMatch {
  readonly matched: boolean;
  readonly lines: string[];
}
// 두 경로에서 같은 기준으로 검색한다. 이 함수는 평가 점수와 지원자 속성을 입력받지 않는다.
export function createRecordMatcher(
  filter: RecordFilter,
): (lines: readonly string[]) => RecordMatch {
  const groups = filter.terms.map((terms) => terms.map(normalize));
  const exclude = (filter.exclude ?? []).map(normalize);
  const metric =
    filter.evidence === 'change'
      ? CHANGE
      : filter.evidence === 'measured'
        ? AMOUNT
        : undefined;
  return (lines) => {
    if (!lines.length) return { matched: false, lines: [] };
    const eligible = filter.performed ? performedLines(lines) : lines;
    if (!eligible.length) return { matched: false, lines: [] };
    const values = eligible.map(normalize);
    if (
      exclude.some((term) => values.some((value) => includesTerm(value, term)))
    )
      return { matched: false, lines: [] };
    const chosen = new Set<string>();
    for (const terms of groups) {
      const index = values.findIndex((value) =>
        terms.some((term) => includesTerm(value, term)),
      );
      if (index < 0) return { matched: false, lines: [] };
      chosen.add(eligible[index]);
    }
    if (metric) {
      const index = eligible.findIndex((line) => metric.test(line));
      if (index < 0) return { matched: false, lines: [] };
      chosen.add(eligible[index]);
    }
    return { matched: true, lines: [...chosen] };
  };
}
