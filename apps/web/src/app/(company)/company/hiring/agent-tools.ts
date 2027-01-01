import { recordLabel, type RecordIds } from './agent-records';
import type { Assessment, HiringData } from '@project-c/contracts';
import { jobStep, type Step } from '../../../../lib/hiring-plan';
import type { Entry } from './assessment-session';
import type { Pipeline } from './agent-pipeline';
import { interpretSearch } from './agent-intent';

export type Applicant = HiringData['people'][number];
export type Context = {
  read?: typeof fetch;
  people: Applicant[];
  organization?: Pick<HiringData, 'jobs' | 'people' | 'events'>;
  now?: number;
  records?: RecordIds;
  entries: Map<string, Entry>;
  selected: Set<string>;
  state: (p: Applicant) => string;
  stages?: readonly string[];
};
export type BatchMemo = { personIds: string[]; text: string };
export type Finding = {
  split?: {
    interviewIds: string[];
    assessmentIds: string[];
    reviewIds: string[];
    rejectionIds: string[];
    interviewMail: boolean;
    rejectionMail: boolean;
  };
  batchMemo?: BatchMemo;
  remainingMemo?: BatchMemo;
  rejectionIds?: string[];
  assessmentSubject?: string;
  reply?: string;
  step: Step;
  pipeline?: Pipeline;
  anonymous?: boolean;
  summary: string;
  ids: string[];
  details: { id: string; label: string; evidence?: string }[];
  text?: string;
  boardSelection?: boolean;
  mail?: boolean;
  afterMoveMail?: { subject: string; body: string };
  mailDraft?: { subject: string; body: string };
  openApplication?: boolean;
  previewAction?: boolean;
  destination?: string;
  draft?: Assessment;
  conversationOnly?: boolean;
  sourceIds?: string[];
  remainingExcluded?: string[];
  table?: { head: string[]; rows: string[][] };
  listLimit?: number;
};
const count = (n: number) => n.toLocaleString('ko-KR') + '명';
function normalize(s: string) {
  return s.toLowerCase().replace(/\s/g, '');
}
// 전형의 진행 여부는 필터를 적용하기 전, 현재 공고의 지원자만으로 판단한다.
// 서류 탈락은 조회용 분류다. 지원자나 전형 상태를 바꾸지 않는다.
export function reachedAssessment(ctx: Context): boolean {
  const stages = ctx.stages ?? [
    '서류',
    'AI 평가',
    '면접',
    '처우협의',
    '합격',
    '불합격',
  ];
  const screening = stages.indexOf('서류');
  const assessment = stages.indexOf('AI 평가');
  if (screening < 0 || assessment <= screening) return false;
  return ctx.people.some((p) => {
    const entry = ctx.entries.get(p.id);
    if (entry && entry.state !== '미응시') return true;
    return p.stage !== '불합격' && stages.indexOf(p.stage) >= assessment;
  });
}

function score(p: Applicant, entry: Entry | undefined, metric: string) {
  const key = normalize(metric).replace(/점수|총점|평가/g, '');
  if (key === '서류') return p.screeningScore;
  if (entry?.state !== '채점 완료' || !entry.report) return;
  const report = entry.report;
  if (key === 'ai') return report.total;
  const index = report.skills.findIndex((s) => normalize(s) === key);
  return index < 0 ? undefined : report.scores[index];
}

function chooseRows(
  step: Step,
  ctx: Context,
  last: string[] | undefined,
  previous: string[] | undefined,
  aliases: Map<string, string>,
) {
  const ref =
    step.from === 'selected'
      ? [...ctx.selected]
      : step.from === 'previous'
        ? previous
        : step.from === 'last'
          ? last
          : undefined;
  const missing = step.from !== 'all' && !ref?.length;
  const byId = ref ? new Map(ctx.people.map((p) => [p.id, p])) : undefined;
  const source =
    step.from === 'all'
      ? ctx.people
      : (ref ?? []).flatMap((id) => byId?.get(id) ?? []);
  const screening = step.stage === '서류 탈락';
  const advanced = screening && reachedAssessment(ctx);
  const relative = step.conditions.filter((c) => c.relative);
  let examined = 0;
  let missingRecords = 0;
  const pool = source.flatMap((p) => {
    const entry = ctx.entries.get(p.id);
    const state =
      entry?.state ??
      (p.inviteId
        ? ctx.state(p)
        : p.stage === 'AI 평가'
          ? '초대 전'
          : '미배정');
    if (screening) {
      if (
        entry ||
        p.inviteId ||
        (p.stage !== '불합격' && !(advanced && p.stage === '서류'))
      )
        return [];
    } else if (step.stage && normalize(step.stage) !== normalize(p.stage))
      return [];
    if (step.state && normalize(step.state) !== normalize(state)) return [];
    if (
      step.role &&
      !normalize(p.position ?? '').includes(normalize(step.role))
    )
      return [];
    if (
      step.who &&
      !(
        aliases.get(step.who.replace(/\s/g, '')) === p.name ||
        step.who === p.name
      )
    )
      return [];
    if (
      step.roles?.length &&
      !step.roles.some((r) => normalize(r) === normalize(p.position ?? ''))
    )
      return [];
    if (step.memo && !p.memo?.includes(step.memo)) return [];
    if (step.records) {
      examined++;
      if (ctx.records?.missing.has(p.id)) missingRecords++;
      if (!ctx.records?.matched.has(p.id)) return [];
    }
    const value = score(p, entry, step.metric);
    const report = entry?.state === '채점 완료' ? entry.report : undefined;
    return [{ p, entry, value, state, report }];
  });
  // 모든 비교 항목의 점수가 있는 동일한 사람들로 평균을 계산한다.
  const scored = pool.filter(({ p, entry, value }) => {
    if (
      (step.min != null ||
        step.max != null ||
        (step.order !== 'none' && !step.records?.evidence)) &&
      value == null
    )
      return false;
    return step.conditions.every((c) => score(p, entry, c.metric) != null);
  });
  const means = relative.map((c) => {
    const sum = scored.reduce(
      (total, r) => total + (score(r.p, r.entry, c.metric) ?? 0),
      0,
    );
    return { ...c, mean: scored.length ? sum / scored.length : 0 };
  });
  const frequencies = new Map<number, number>();
  if (step.tiedMetric) {
    for (const { p, entry } of scored) {
      const n = score(p, entry, step.tiedMetric);
      if (n != null) frequencies.set(n, (frequencies.get(n) ?? 0) + 1);
    }
  }
  const rows = scored.filter(({ p, entry, value }) => {
    if (step.tiedMetric) {
      const n = score(p, entry, step.tiedMetric);
      if (n == null || (frequencies.get(n) ?? 0) < 2) return false;
    }
    if (value != null && (value < (step.min ?? 0) || value > (step.max ?? 100)))
      return false;
    if (
      !step.conditions.every((c) => {
        const n = score(p, entry, c.metric);
        return (
          n != null &&
          n >= (c.min ?? 0) &&
          n <= (c.max ?? 100) &&
          (c.gt == null || n > c.gt) &&
          (c.lt == null || n < c.lt)
        );
      })
    )
      return false;
    return means.every((c) => {
      const n = score(p, entry, c.metric);
      return n != null && (c.relative === 'below' ? n < c.mean : n > c.mean);
    });
  });
  if (step.order !== 'none')
    rows.sort((a, b) => {
      if (a.value == null || b.value == null)
        return Number(a.value == null) - Number(b.value == null);
      const diff =
        ((b.value ?? 0) - (a.value ?? 0)) * (step.order === 'high' ? 1 : -1);
      if (diff) return diff;
      for (const c of means) {
        const delta =
          (score(a.p, a.entry, c.metric) ?? 0) -
          (score(b.p, b.entry, c.metric) ?? 0);
        if (delta) return c.relative === 'below' ? delta : -delta;
      }
      return 0;
    });
  let end = step.take ?? rows.length;
  if (step.ties && step.order !== 'none') {
    while (
      end > 0 &&
      end < rows.length &&
      rows[end].value === rows[end - 1].value
    )
      end++;
  }
  const listed = rows.slice(0, end);
  if (step.group === '직무' && step.listAll)
    listed.sort((a, b) =>
      (a.p.position ?? '').localeCompare(b.p.position ?? '', 'ko'),
    );
  return {
    rows: listed,
    missing,
    means,
    population: pool.length,
    examined,
    missingRecords,
    scored: scored.length,
    matched: rows.length,
    advanced,
  };
}
export function runQuery(
  step: Step,
  ctx: Context,
  last: string[] | undefined,
  previous: string[] | undefined,
  aliases: Map<string, string>,
): Finding {
  const {
    rows,
    missing,
    means,
    population,
    scored,
    matched,
    advanced,
    examined,
    missingRecords,
  } = chooseRows(step, ctx, last, previous, aliases);
  const scope = [
    step.from === 'last'
      ? '앞선 명단'
      : step.from === 'selected'
        ? '선택한 지원자'
        : '',
    step.stage,
    step.state,
    step.role,
    step.roles?.join(' · '),
    step.tiedMetric && step.tiedMetric + ' 동점자',
    step.ties && step.take && '동점자 포함',
    ...step.conditions
      .filter(
        (c) => c.min != null || c.max != null || c.gt != null || c.lt != null,
      )
      .map(
        (c) =>
          c.metric +
          ' ' +
          [
            c.min != null ? c.min + '점 이상' : '',
            c.max != null ? c.max + '점 이하' : '',
            c.gt != null ? c.gt + '점 초과' : '',
            c.lt != null ? c.lt + '점 미만' : '',
          ]
            .filter(Boolean)
            .join(' '),
      ),
    aliases.get(step.who?.replace(/\s/g, '') ?? '') ??
      (/^후보\s*\d+$/.test(step.who ?? '') ? undefined : step.who),
    step.memo && '메모에 ‘' + step.memo + '’ 포함',
    step.min != null && step.metric + ' ' + step.min + '점 이상',
    step.max != null && step.metric + ' ' + step.max + '점 이하',
    !means.length &&
      step.order !== 'none' &&
      step.metric + ' 점수 ' + (step.order === 'high' ? '높은 순' : '낮은 순'),
  ]
    .filter(Boolean)
    .join(' · ');
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key =
      step.group === '전형'
        ? row.p.stage
        : step.group === '직무'
          ? row.p.position || '직무 미기재'
          : step.group === '상태'
            ? row.state
            : '전체';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const showMean = step.stats
    ? ['both', 'mean'].includes(step.stats)
    : !step.state && !step.records && step.group !== '상태';
  const showMedian = step.stats === 'both' || step.stats === 'median';
  const head = [step.group, '인원'];
  if (showMean) head.push(step.metric + ' 평균');
  if (showMedian) head.push(step.metric + ' 중앙값');
  const groupRows = Array.from(groups, ([key, items]) => {
    const values = items.flatMap((r) => r.value ?? []).sort((a, b) => a - b);
    const n = values.length;
    const median =
      (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2;
    const record = [key, count(items.length)];
    const format = (value: number) =>
      n
        ? value.toFixed(1) +
          '점' +
          (n < items.length ? ' (' + count(n) + ' 기준)' : '')
        : '';
    if (showMean) record.push(format(values.reduce((a, b) => a + b, 0) / n));
    if (showMedian) record.push(format(median));
    return record;
  });
  if (step.group !== '없음' && rows.length)
    groupRows.push([
      '합계',
      count(rows.length),
      ...head.slice(2).map(() => ''),
    ]);
  const stats = groupRows
    .map((record) =>
      [
        record[0] + ' ' + record[1],
        ...record.slice(2).map((cell, i) => cell && head[i + 2] + ' ' + cell),
      ]
        .filter(Boolean)
        .join(' · '),
    )
    .join('\n');
  const table =
    step.table && step.group !== '없음' && rows.length
      ? { head, rows: groupRows }
      : undefined;
  let summary = missing
    ? step.from === 'selected'
      ? '먼저 지원자를 선택해 주세요.'
      : '앞선 명단이 비어 있어요. 대상을 지정해 주세요.'
    : rows.length
      ? [scope, stats].filter(Boolean).join('\n')
      : [scope, '조건에 맞는 지원자가 없습니다.'].filter(Boolean).join('\n');
  if (
    !missing &&
    !matched &&
    (step.show === 'summary' || step.conditions.length)
  ) {
    summary = [scope, '조건에 맞는 지원자 0명'].filter(Boolean).join(' · ');
    if (
      step.state === '미응시' &&
      step.from === 'all' &&
      !step.role &&
      !step.stage &&
      !step.who &&
      !step.memo &&
      !step.conditions.length &&
      step.min == null &&
      step.max == null
    ) {
      const entered = ctx.people.filter((p) => ctx.entries.has(p.id));
      summary =
        entered.length &&
        entered.every((p) => ctx.entries.get(p.id)?.state === '채점 완료')
          ? '미응시 0명 · 배정된 ' + count(entered.length) + ' 모두 채점 완료'
          : '미응시 0명';
    }
  }
  if (!missing && means.length) {
    const criteria = means
      .map(
        (c) =>
          c.metric +
          ' ' +
          Number(c.mean.toFixed(1)) +
          '점 ' +
          (c.relative === 'below' ? '미만' : '초과'),
      )
      .join(' · ');
    summary = [
      scope,
      scored
        ? '비교 대상 ' + count(scored) + '의 평균 기준'
        : '비교할 점수가 모두 있는 지원자가 없습니다.',
      scored ? criteria + ' · ' + count(matched) : '',
      rows.length < matched
        ? '이 중 ' +
          step.metric +
          ' 점수 ' +
          (step.order === 'low' ? '낮은' : '높은') +
          ' 순으로 ' +
          count(rows.length)
        : '',
      step.group !== '없음' ? stats : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  const rejected = step.stage === '서류 탈락';
  if (!missing && !step.records && rejected && !population) {
    summary =
      advanced || step.role || step.from !== 'all'
        ? '해당 조건으로 서류에서 탈락한 지원자가 없어요.'
        : '아직 AI 평가로 넘어간 사람이 없고, 서류에서 불합격 처리된 지원자도 없어요.';
  } else if (
    !missing &&
    rejected &&
    !step.records &&
    !scored &&
    !step.conditions.length &&
    step.metric === '서류'
  ) {
    summary =
      '서류 탈락자 ' + count(population) + '의 서류 점수가 등록되지 않았어요.';
  } else if (
    !step.records &&
    (rejected || step.stage === '서류') &&
    rows.length &&
    step.order === 'high' &&
    step.metric === '서류' &&
    step.min == null &&
    step.max == null &&
    !step.conditions.length &&
    step.group === '없음' &&
    !step.memo &&
    !step.who
  ) {
    summary =
      [
        step.from === 'last'
          ? '앞선 명단'
          : step.from === 'selected'
            ? '선택한 지원자'
            : '',
        step.role,
        (rejected ? '서류 탈락자 ' : '서류 전형 ') +
          count(population) +
          (population > scored ? ' 중 ' + count(scored) + ' 채점' : ''),
      ]
        .filter(Boolean)
        .join(' · ') +
      '\n서류 점수 상위 ' +
      count(rows.length);
  }
  if (step.records && !missing) {
    const coverage = [
      count(examined - missingRecords) + ' 확인',
      missingRecords ? '자료 없음 ' + count(missingRecords) : '',
      count(matched) + ' 일치',
    ]
      .filter(Boolean)
      .join(' · ');
    summary = [
      recordLabel(step.records),
      [scope, coverage].filter(Boolean).join(' · '),
      means.length
        ? summary
        : step.group !== '없음'
          ? stats
          : rows.length < matched
            ? count(rows.length) + ' 표시'
            : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  // 채팅에서는 질문에 먼저 답하고, 계산에 쓴 범위와 집계는 펼쳐 볼 수 있게 한다.
  let reply: string | undefined;
  if (
    !missing &&
    !step.writer &&
    step.action === 'none' &&
    !table &&
    step.group === '없음' &&
    step.show !== 'text'
  ) {
    if (step.records) {
      const available = examined - missingRecords;
      reply =
        available === 0
          ? '이 조건을 확인할 수 있는 기록이 아직 없어요.'
          : `기록이 있는 ${count(available)}을 확인했어요. ` +
            (matched
              ? `그중 ${count(matched)}이 조건에 맞아요.`
              : '요청하신 내용은 찾지 못했어요.');
    } else if (means.length && scored) {
      reply = `점수를 비교할 수 있는 ${count(scored)} 중 ${count(matched)}이 조건에 맞아요.`;
    } else if (!matched && !rejected && !step.state) {
      reply = '이 조건에 맞는 지원자를 찾지 못했어요.';
    } else if (
      matched &&
      step.show === 'summary' &&
      (!step.stats || step.stats === 'count') &&
      !scope &&
      step.from === 'all' &&
      !previous &&
      matched === ctx.people.length
    ) {
      reply = `이 공고에 지원한 사람은 모두 ${count(matched)}이에요.`;
    } else if (matched && step.show === 'list' && !step.who && !step.state) {
      const order =
        step.order === 'none'
          ? ''
          : `${step.metric} 점수가 ${step.order === 'high' ? '높은' : '낮은'} 순서로 `;
      reply =
        rows.length < matched
          ? `${count(matched)} 중 ${order}${count(rows.length)}을 추렸어요.`
          : order
            ? `${count(matched)}을 ${order}정리했어요.`
            : `조건에 맞는 지원자는 ${count(matched)}이에요.`;
    }
  }
  return {
    step,
    reply,
    summary,
    ids: rows.map((r) => r.p.id),
    sourceIds: step.from === 'last' ? last : undefined,
    table,
    listLimit: step.listAll ? 50 : 5,
    details: rows
      .slice(0, step.listAll ? 50 : 10)
      .map(({ p, report, state, value }) => {
        const skills = report?.skills
          .map((skill, i) => ({ skill, score: report.scores[i] }))
          .sort((a, b) => b.score - a.score);
        const label = [
          p.position,
          !step.stage &&
            !means.length &&
            !(p.stage === '서류' && p.screeningScore != null) &&
            !(p.stage === 'AI 평가' && report) &&
            p.stage,
          !step.state &&
            !means.length &&
            !step.listAll &&
            state !== '미배정' &&
            state,
          p.screeningScore != null && '서류 ' + p.screeningScore + '점',
          report && 'AI ' + report.total + '점',
          ((!means.length && !step.listAll) || step.show === 'compare') &&
            skills
              ?.slice(0, step.show === 'compare' ? 6 : 1)
              .map((x) => x.skill + ' ' + x.score + '점')
              .join(' · '),
          value != null &&
            step.metric !== '서류' &&
            step.metric !== 'AI' &&
            !skills
              ?.slice(0, step.show === 'compare' ? 6 : 1)
              .some((x) => x.skill === step.metric) &&
            step.metric + ' ' + value + '점',
        ]
          .filter(Boolean)
          .join(' · ');
        const evidence =
          means.length && report ? report.evidence.proof : undefined;
        return { id: p.id, label, evidence };
      }),
  };
}
export function offlineStep(
  q: string,
  positions: string[] = [],
): Step | undefined {
  const search = interpretSearch(q, positions);
  if (search) return search;
  const query = normalize(q);
  if (
    /^(?:전체|공고전체)지원자(?:는|가|수는)?몇명(?:이야|이죠|인가요|인지|이니)?[?？.]?$/.test(
      query,
    )
  )
    return jobStep.parse({ show: 'summary' });
  if (/^(전형|직무)별인원$/.test(query))
    return jobStep.parse({ group: query.slice(0, 2), show: 'summary' });
  if (query === '응시현황')
    return jobStep.parse({ stage: 'AI 평가', group: '상태', show: 'summary' });
  const m = query.match(
    /^(?:서류)?(\d{1,3})점이상(?:인원|몇명|보여줘|찾기)?[?？]?$/,
  );
  if (m) return jobStep.parse({ stage: '서류', min: Number(m[1]) });
}
