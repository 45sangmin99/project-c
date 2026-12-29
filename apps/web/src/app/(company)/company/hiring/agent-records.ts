import {
  applicantMatchesSchema,
  recordFilterSchema,
  createRecordMatcher,
  type RecordFilter,
} from '@project-c/contracts';
import {
  recordSearchSchema,
  type RecordSearch,
  type Step,
} from '../../../../lib/hiring-plan';
import type { Applicant, Context } from './agent-tools';

export type RecordIds = { matched: Set<string>; missing: Set<string> };

export function localSections(
  search: RecordSearch,
  ctx: Context,
  person: Applicant,
): string[] {
  if (search.source === '메모') return person.memo?.trim() ? [person.memo] : [];
  const entry = ctx.entries.get(person.id);
  if (search.source !== 'AI' || entry?.state !== '채점 완료' || !entry.report)
    return [];
  const fields = entry.report.evidence;
  if (search.field)
    return fields[search.field].trim() ? [fields[search.field]] : [];
  return [fields.proof, fields.decision, fields.prompt, fields.limit].filter(
    (line) => !!line.trim(),
  );
}

export async function findRecords(
  search: RecordSearch,
  ctx: Context,
  url: string,
  signal: AbortSignal,
): Promise<RecordIds> {
  const matched = new Set<string>();
  const missing = new Set<string>();
  const { terms, exclude, evidence, performed } = search;
  const filter: RecordFilter = { terms, exclude, evidence, performed };
  if (search.source !== '서류') {
    const match = createRecordMatcher(filter);
    for (const p of ctx.people) {
      const lines = localSections(search, ctx, p);
      if (!lines.length) missing.add(p.id);
      else if (match(lines).matched) matched.add(p.id);
    }
    return { matched, missing };
  }
  let after: string | null = null;
  do {
    signal.throwIfAborted();
    const page: Response = await (ctx.read ?? fetch)(url + '/search', {
      method: 'POST',
      cache: 'no-store',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Sphinx-Request': 'hiring',
      },
      body: JSON.stringify({ filter, after: after ?? undefined }),
    });
    if (!page.ok) throw Error('application search');
    const data = applicantMatchesSchema.parse(await page.json());
    if (after && data.next && data.next <= after) throw Error('invalid cursor');
    for (const id of data.matches) matched.add(id);
    for (const id of data.missing) missing.add(id);
    after = data.next;
  } while (after);
  return { matched, missing };
}

export function recordLabel(search: RecordSearch): string {
  const field =
    search.field &&
    { proof: '검증', decision: '설계', prompt: '지시', limit: '미흡한 점' }[
      search.field
    ];
  const source =
    search.source === '서류'
      ? '지원서'
      : search.source === 'AI'
        ? 'AI 평가' + (field ? ' ' + field : '')
        : '메모';
  return [
    source,
    ...search.terms.map((t) =>
      t.length > 3 ? t[0] + ' 등' : t.join(' 또는 '),
    ),
    search.exclude?.length && search.exclude.join(', ') + ' 제외',
    search.evidence === 'change'
      ? '수치로 확인되는 변화'
      : search.evidence === 'measured'
        ? '정량 실적'
        : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function matchedExcerpts(
  records: RecordSearch,
  lines: string[],
): string[] {
  const selected = createRecordMatcher(records)(lines);
  if (!selected.matched)
    return ['검색 이후 기록이 바뀌었어요. 다시 확인해 주세요.'];
  const words = records.terms.flat();
  return (selected.lines.length ? selected.lines : lines.slice(0, 1)).map(
    (raw) => {
      const clean = raw
        .replace(/[\w.+-]+@[\w.-]+/g, '[이메일]')
        .replace(/01\d[- ]?\d{3,4}[- ]?\d{4}/g, '[전화번호]')
        .trim();
      if (clean.length <= 220) return clean;
      const at =
        words
          .map((t) => clean.toLowerCase().indexOf(t.toLowerCase()))
          .filter((n) => n >= 0)
          .sort((a, b) => a - b)[0] ?? clean.search(/\d/);
      const start = Math.max(0, at - 70);
      return (
        (start ? '…' : '') +
        clean.slice(start, start + 210) +
        (start + 210 < clean.length ? '…' : '')
      );
    },
  );
}

// 본문을 먼저 찾아야 하는 요청을 점수나 전형만으로 처리하지 않는다.
export function needsRecords(question: string): boolean {
  const q = question.replace(/\s/g, '').toLowerCase();
  if (
    /면접질문|꼬리질문|보낼메일|안내문|공고문|평가기준|답장|작성해|초안/.test(q)
  )
    return false;
  const content =
    /경험|기술스택|보유기술|써본|해본|해봤|다뤄|다룬|다뤘|사용한|사용해본|쓴사람|개발한|운영한|구현한|구현해|직접만|설계한|개선한|개선했|단축한|줄인|줄였|늘린|높인|낮춘|관리한|수치로|수치화|정량|전후|프로젝트|성과를|메모에|메모에서|지원서에|지원서에서|이력서에|평가근거|응시기록|평가기록|증거|검증한|검증해본|테스트한|테스트를|해결한|담당한|언급|적어낸|기재한|포트폴리오|명시한|적힌/.test(
      q,
    );
  const literal =
    /[“"'‘][^”"'’]+[”"'’]/.test(q) ||
    /[a-z]{2,}/.test(q.replace(/ai|csv|hr/g, ''));
  return (
    (content || literal) &&
    /찾|검색|가려|알려|추려|누구|뽑|보여|있나|있어|있는|있을|몇명|한사람|지원자|후보|명단|골라|남겨|목록|사람|대상/.test(
      q,
    )
  );
}

function material(question: string): Pick<RecordSearch, 'source' | 'field'> {
  const q = question.replace(/\s/g, '');
  if (/메모|코멘트/.test(q)) return { source: '메모' };
  if (/지원서|이력서|서류(?:에서|내용|에적)|경력기술서/.test(q))
    return { source: '서류' };
  if (
    !/AI(?:활용|역량)?(?:평가|답변|응시|리포트|테스트|시험)|평가(?:기록|근거|과정|리포트)|채점(?:결과|근거)|응시기록|프롬프트/i.test(
      q,
    )
  )
    return { source: '서류' };
  const field = /프롬프트|지시문|요청문/.test(q)
    ? 'prompt'
    : /한계|누락|놓친|못했|빠뜨|미흡/.test(q)
      ? 'limit'
      : /검증|테스트한|확인한|재현/.test(q)
        ? 'proof'
        : /선택한|채택한|설계한/.test(q)
          ? 'decision'
          : undefined;
  return { source: 'AI', field };
}

const alternatives = /또는|혹은|아니면|이나|거나|둘\s*중\s*하나|\bor\b/i;
const negation = /제외|말고|아닌|빼|없는|없이|않|못한|아니고/;

function recordInput(question: string, positions: string[]): string {
  return (
    positions
      .reduce((q, r) => q.replaceAll(r, ' '), question)
      .replace(
        /(?:지금\s*|현재\s*|이\s*)?공고\s*(?:전체)?(?:에서|에|의)?|(?:그|이|해당|방금)\s*(?:명단|지원자|결과)\s*(?:중에서|중|에서)?/g,
        ' ',
      )
      .replace(
        /(?:AI\s*(?:활용|역량)?\s*평가|지원서|이력서|메모|서류|응시\s*기록|채점\s*결과)(?:\s*(?:전형|단계|내용))?(?:에서|에|상|로|는|의)?/gi,
        ' ',
      )
      .replace(
        /(?:지원자|사람|후보)(?:들|이|을|명단|은|는|도|만|이라도)?/g,
        ' ',
      )
      .replace(
        /(?:찾아|골라|보여|알려|뽑아|추려)\s*(?:주세?요|줘|봐)|몇\s*명(?:이야)?/g,
        ' ',
      )
      .replace(/\s+/g, ' ')
      .trim() || question
  );
}

function anchors(input: string): string[] {
  const quoted = [...input.matchAll(/[“"'‘]([^”"'’\n]{1,60})[”"'’]/g)].map(
    (m) => m[1],
  );
  if (quoted.length) return quoted;
  return [
    ...new Set(
      (input.match(/[a-z][a-z\d+#]*(?:[.-][a-z\d]+)*/gi) ?? []).filter(
        (t) => !/^(ai|hr|csv|or|and)$/i.test(t),
      ),
    ),
  ];
}

const resultVerbs = [
  ['단축', '줄였', '줄인', '감소', '절감'],
  ['증가', '늘렸', '늘린', '높였', '향상'],
];
const assessmentTerms = [
  ['동시', '병렬'],
  ['요청', '호출'],
  ['재실행', '재시도'],
  ['누락', '유실'],
  ['복구', '복원'],
];
const ignoredWords = new Set(
  (
    '활용 작성 사용 포함 보유 개발자 실무 경험 경험자 경력 관련 다룬 다뤄본 다뤄 다뤘던 다뤄봤던 쓰는 쓴 써본 써봤지만 써봤던 해본 해봤던 했던 한 했는지 있는 있는지 있던 있나 있어 있을까 있나요 했어 계신 했는가 ' +
    '직접 실제 프로젝트 업무 작업자 지원서 내용 적은 적힌 언급 기재 명시 보여준 적어낸 적어둔 적혀 적어 제시 나타낸 설명 같이 함께 둘 모두 다 그리고 중 중에서 앞선 방금 명단 전체 전부 결과 찾아 찾아줘 알려 바랍니다 누구 있니 하는 하면서 보내 보낸 통해 중인 정리 기준 근거 기술 스택 실적 성과 수치 숫자 수치화 정량 정량적 계량 전후 ' +
    '현재 지금 탈락자 탈락 불합격 면접 단계 전형 그중 이중 여기서 지원자 선택 선택된 평가 추가 만큼 까지 하면 경우 사람 몇명 몇 명 표로 했던 또 대해 대한 제대로 특히 그 해당 기억 얼마 이상 이하 미만 초과 상위 하위 순서 높은 낮은 순'
  ).split(' '),
);

// 명시된 원문 단어는 모델이 누락하더라도 유지한다. 조사와 단순 활용 어미만 정리한다.
function lexicalTerms(input: string): string[] {
  const plain = input
    .replace(
      /[“"'‘][^”"'’\n]{1,60}[”"'’]|[a-z\d.+#-]+(?:랑|이랑|하고|이나|와|과|을|를|는|은|이|가)?/gi,
      ' ',
    )
    .replace(
      /(?:몇\s*명|직무별|단계별|전형별|직군별|몇\s*건|전형\s*진행\s*중|(?:앞선|선택한|방금)\s*명단)/g,
      ' ',
    );
  const words = (plain.match(/[가-힣]+/g) ?? []).flatMap((raw) => {
    if (
      ignoredWords.has(raw) ||
      /^(또는|혹은|아니면|그리고|제외해서|제외하고|빼고|말고|이라고|라고|인원수|몇명|점수|명만|명씩|했나요|해줘|보여줘|확인해줘|해주세요)$/.test(
        raw,
      )
    )
      return [];
    const word = raw
      .replace(/(?<=[가-힣])(?:을|를|은|는)$/, '')
      .replace(
        /(?<=[가-힣]{2})(이랑|에서|에게|으로|보다|까지|이상|하는|했던|하고|해서|해본|하며|했는지|하거나|이거나|을|를|이|가|와|과|은|는|도|한|에|로|만|의)$/,
        '',
      );
    if (
      ignoredWords.has(word) ||
      /^(한|했|로|과|는|를|을|와|에|중|이|가|도|만|및|된|씩|몇|점|명|명만)$/.test(
        word,
      )
    )
      return [];
    return [word];
  });
  return [...new Set(words)];
}

function conditionWords(
  input: string,
  field: RecordSearch['field'],
): string[][] {
  const words = lexicalTerms(input);
  const groups: string[][] = [];
  const variants =
    field === 'proof' ? [...resultVerbs, ...assessmentTerms] : resultVerbs;
  for (const token of words) {
    if (field === 'proof' && /^(검증|테스트|재현|확인)$/.test(token)) continue;
    const group = variants.find((words) => words.includes(token)) ?? [token];
    if (!groups.some((g) => g.includes(token))) groups.push(group);
  }
  return groups;
}

function evidenceType(input: string): RecordFilter['evidence'] {
  if (!/숫자|수치|정량|계량|전후/.test(input)) return;
  return /전후|변화|개선|증감/.test(input) ? 'change' : 'measured';
}

function literalConditions(input: string): RecordFilter | undefined {
  const terms = anchors(input);
  if (!terms.length || terms.length > 5) return;
  const exclude = terms.filter((term) => {
    const after = input.slice(input.indexOf(term) + term.length);
    return /^[”"'’]?\s*(?:은|는|을|를|이|가|만)?\s*(?:제외|빼|말고|없이|아닌|안\s*쓴)/.test(
      after,
    );
  });
  if (negation.test(input) && !exclude.length) return;
  const positives = terms.filter((t) => !exclude.includes(t));
  return {
    terms:
      positives.length && alternatives.test(input)
        ? [positives]
        : positives.map((t) => [t]),
    exclude: exclude.length ? exclude : undefined,
  };
}

// 명확한 명사·기술·인용문은 먼저 처리한다. 복잡한 관계나 활용형은 검색 전용 모델이 분해한다.
export function literalRecords(question: string): RecordSearch | undefined {
  const input = recordInput(question, []);
  const source = material(question);
  const typed = literalConditions(input);
  if (negation.test(input) && !typed?.exclude) return;
  const terms = conditionWords(input, source.field);
  if (
    terms.some((group) =>
      group.some(
        (w) =>
          w.length > 7 ||
          /는데|면서|던데|에다|거나|지만|도록|했고|했을|았던|했던|살린|하고자|내고/.test(
            w,
          ),
      ),
    )
  )
    return;
  if (alternatives.test(input) && terms.length > 0) return;
  return recordSearchSchema.safeParse({
    ...source,
    terms: [...(typed?.terms ?? []), ...terms],
    exclude: typed?.exclude,
    evidence: evidenceType(input),
  }).data;
}

// 주어진 단어를 뺀 검색이나 새로 만든 제외 조건은 사용하지 않는다.
export function resolveFilter(
  question: string,
  input: string,
  filter: RecordFilter,
): RecordSearch | undefined {
  const explicit = literalRecords(question);
  if (explicit) return explicit;
  const clean = (term: string) => term.trim().toLowerCase().replace(/\s/g, '');
  const normalized = clean(input);
  const inQuestion = (term: string) => normalized.includes(clean(term));
  const exclude = negation.test(input)
    ? filter.exclude?.filter(inQuestion)
    : undefined;
  if (negation.test(input) && !exclude?.length) return;
  const materialSource = material(question);
  const required = conditionWords(input, materialSource.field).filter(
    (g) => !g.some((w) => exclude?.includes(w)),
  );
  const literals = anchors(input).filter(
    (w) => !exclude?.some((t) => clean(t) === clean(w)),
  );
  const groups = filter.terms
    .map((words) => [
      ...new Set(
        words
          .map((t) => t.replace(/\s+(?:경험|경력|사용|보유|관련)$/, '').trim())
          .filter((t) => !!t && !ignoredWords.has(t)),
      ),
    ])
    .filter((words) => words.some(inQuestion));
  for (const key of literals) {
    if (!groups.some((g) => g.some((t) => clean(key) === clean(t))))
      groups.push([key]);
  }
  if (!alternatives.test(input))
    for (const words of required) {
      if (
        !groups.some((g) =>
          g.some((t) =>
            words.some(
              (w) => clean(w).includes(clean(t)) || clean(t).includes(clean(w)),
            ),
          ),
        )
      )
        groups.push(words);
    }
  return recordSearchSchema.safeParse({
    ...materialSource,
    terms: groups,
    exclude,
    evidence: evidenceType(input),
  }).data;
}

export async function planRecords(
  question: string,
  org: string,
  positions: string[],
  signal: AbortSignal,
): Promise<RecordSearch | undefined> {
  const input = recordInput(question, positions);
  const scoped = positions.reduce((q, r) => q.replaceAll(r, ' '), question);
  const fixed = literalRecords(scoped);
  if (fixed) return fixed;
  const res = await fetch('/api/company/model', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal,
    body: JSON.stringify({ mode: 'records', question: input, org }),
  });
  if (!res.ok) throw Error(res.status === 429 ? 'limit' : 'model');
  return resolveFilter(
    scoped,
    input,
    recordFilterSchema.parse(await res.json()),
  );
}

export function normalizeRecordStep(step: Step, question: string): void {
  if (!step.records) return;
  const q = question.replace(/\s/g, '');
  step.records.performed =
    step.records.field === 'proof' ||
    (step.records.source === '서류' &&
      /경험|한사람|써본|실제|직접|다뤄|했던|사용해/.test(q) &&
      !/언급|표기|기재|계획|희망/.test(q));
  if (
    !/순위|상위|하위|점수|고득점|몇점|높은순|낮은순|동점|\d+점|평균|중앙값|잘본|못본/.test(
      q,
    )
  ) {
    step.order = 'none';
    step.conditions = [];
    step.min = undefined;
    step.max = undefined;
    step.stats = 'count';
  }
  if (
    step.records.source === '서류' &&
    step.stage === '서류' &&
    !/서류(?:전형|단계|에남|에있|탈락)/.test(q)
  )
    step.stage = undefined;
  if (
    step.records.source === 'AI' &&
    step.stage === 'AI 평가' &&
    !/평가(?:전형|단계|에남|에있)/.test(q)
  )
    step.stage = undefined;
  if (
    !/몇명|몇건|인원|통계|요약|집계|비율|현황|분포|직무별|전형별/.test(q) &&
    !step.writer
  )
    step.show = 'list';
  if (/몇명|몇건|인원수/.test(q) && !/명단|목록|누구|이름/.test(q))
    step.show = 'summary';
}
