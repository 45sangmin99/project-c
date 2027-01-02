import { z } from 'zod';
import {
  choiceMarks,
  idAnswerIssue,
  type AssessmentCriterion,
} from '@project-c/contracts';

const id = z.string().regex(/^[A-Z]$/);
const count = z.int().min(0).max(1_000_000);
const table = z
  .array(z.tuple([id, count, count]))
  .min(1)
  .max(50)
  .refine((rows) => new Set(rows.map((row) => row[0])).size === rows.length);

export function selection(question: string, key: string): number {
  const options = question.split('\n').slice(1);
  if (
    options.length !== 4 ||
    options.some((s, i) => !s.startsWith(choiceMarks[i] + ' ')) ||
    !options.includes(key)
  )
    throw new Error('선택지와 정답표 불일치');
  return options.indexOf(key) + 1;
}

const comparison = z.object({
  metric: z.enum(['increase', 'decline', 'growth', 'volume']),
  threshold: count.positive(),
  rows: table,
});

// 자료에 적힌 정수에서 다시 계산한다. 증가율 비교에서 반올림 때문에 순위가 바뀌지 않게 한다.
function evaluateRows({ metric, threshold, rows }: z.infer<typeof comparison>) {
  const facts = rows.map(([id, before, after]) => {
    const numerator = {
      increase: after - before,
      decline: before - after,
      growth: after - before,
      volume: after,
    }[metric];
    const denominator = metric === 'growth' ? before : 1;
    return {
      id,
      before,
      after,
      eligible: before >= threshold,
      numerator,
      denominator,
    };
  });
  const ranked = facts
    .filter((row) => row.eligible)
    .sort(
      (a, b) =>
        b.numerator * a.denominator - a.numerator * b.denominator ||
        a.id.localeCompare(b.id),
    );
  return { facts, metric, threshold, ranked };
}

export function compareRows(raw: unknown, key: string) {
  const { facts, metric, threshold, ranked } = evaluateRows(
    comparison.parse(raw),
  );
  const best = ranked[0];
  if (!best || key.slice(2).trim() !== best.id)
    throw new Error('수치와 정답표 불일치');
  return { metric, threshold, facts, selected: best.id };
}

const correctionBatch = comparison.extend({
  extended: z.boolean(),
  changes: z
    .array(
      z.tuple([
        z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
        id,
        z.enum(['BEFORE', 'AFTER']),
        count.positive(),
        z.enum(['승인', '반려', '대기']),
      ]),
    )
    .min(1)
    .max(50),
});

// 원본 판단은 유지한다. 마감마다 원본에서 출발해 ID·항목별 마지막 승인값으로 교체한다.
export function checkDecisions(
  raw: unknown,
  materials: string,
  original: ReturnType<typeof compareRows>,
) {
  const data = correctionBatch.parse(raw);
  const lines = materials.split('\n').slice(2);
  if (
    lines.length !== data.changes.length ||
    data.changes.some(
      ([at, code], i) =>
        lines[i] !== data.changes[i].join(' | ') ||
        !data.rows.some(([item]) => item === code) ||
        (i > 0 && data.changes[i - 1][0] >= at),
    )
  )
    throw new Error('정정 이력과 원본 불일치');
  const proposalMetric =
    original.metric === 'volume'
      ? 'increase'
      : original.metric === 'decline'
        ? 'decline'
        : 'volume';
  const proposal = evaluateRows({
    ...data,
    threshold: 0,
    metric: proposalMetric,
  }).ranked[0];
  const snapshots = (data.extended ? ['16:00', '16:10'] : ['16:00']).map(
    (cutoff) => {
      const rows = structuredClone(data.rows);
      const applied = new Map<string, string>();
      for (const [at, code, field, value, state] of data.changes) {
        if (at > cutoff || state !== '승인') continue;
        const row = rows.find(([item]) => item === code)!;
        row[field === 'BEFORE' ? 1 : 2] = value;
        applied.set(code + '.' + field, at);
      }
      const ranked = evaluateRows({ ...data, rows }).ranked;
      if (ranked.length < 2) throw new Error('정정 후 비교 대상 부족');
      return { cutoff, applied: Object.fromEntries(applied), ranked };
    },
  );
  return {
    original: evaluateRows(data).ranked,
    proposal: {
      metric: proposalMetric,
      id: proposal.id,
      before: proposal.before,
      eligible: proposal.before >= data.threshold,
    },
    snapshots,
  };
}

export const idTasks = z.object({
  analysis: z.enum(['next', 'alternate', 'overall']),
  decision: z.enum(['direction', 'ten', 'rate']),
});

// 출제 당시의 두 기간 수치로 다시 풀어 보고, 정답표가 다르면 점수를 확정하지 않는다.
export function checkShortAnswers(
  comparison: ReturnType<typeof compareRows>,
  tasks: z.infer<typeof idTasks>,
  key: Record<string, string>,
  values: [string, string],
): AssessmentCriterion[] {
  const { facts, metric, threshold } = comparison;
  const valid = facts.filter((row) => row.eligible);
  const next = tasks.analysis === 'next';
  const all = tasks.analysis === 'overall';
  const ranked = [...(all ? facts : valid)].sort((a, b) => {
    const difference = next
      ? b.numerator * a.denominator - a.numerator * b.denominator
      : metric === 'volume'
        ? b.after - b.before - (a.after - a.before)
        : b.after - a.after;
    return difference || a.id.localeCompare(b.id);
  });
  const selected = ranked[next ? 1 : 0];
  const down = metric === 'decline';
  const list = valid
    .filter(({ before, after }) => {
      const change = down ? before - after : after - before;
      if (tasks.decision === 'rate') return 100 * change >= 5 * before;
      return tasks.decision === 'ten' ? change >= 10 : change > 0;
    })
    .map((r) => r.id)
    .sort();
  if (
    !selected ||
    list.length < 2 ||
    selected.id !== key['2번'] ||
    list.join(',') !== key['3번']
  )
    throw new Error('단답형 정답표와 원본 자료 불일치');
  const scope = all ? '모든 ID' : '이전 건수가 ' + threshold + '건 이상인 ID';
  const target = metric === 'volume' ? '증가 건수' : '이번 건수';
  const cutoff = { direction: '', ten: '10건 이상 ', rate: '5% 이상 ' }[
    tasks.decision
  ];
  const reasons = [
    next
      ? '지침에 따른 1순위는 ' +
        ranked[0].id +
        ', 2순위는 ' +
        selected.id +
        '입니다.'
      : scope +
        ' 중 ' +
        target +
        '가 가장 큰 곳은 ' +
        selected.id +
        '입니다. (' +
        selected.before +
        '건 → ' +
        selected.after +
        '건)',
    '이전 건수가 ' +
      threshold +
      '건 이상이고 이번에 ' +
      cutoff +
      (down ? '감소' : '증가') +
      '한 ID는 ' +
      list.join(',') +
      '입니다.',
  ];
  return values.map((raw, i) => {
    const text = raw.trim();
    const issue = idAnswerIssue(text, i === 1);
    const correct = text === key[i + 2 + '번'];
    const status = !text ? '미응답' : correct ? '정답' : '오답';
    return {
      id: 'short-' + (i + 2),
      title: (i === 0 ? '2번 · ID 한 개' : '3번 · ID 목록') + ' · ' + status,
      source: 'calculation',
      points: 50,
      score: correct ? 50 : 0,
      detail: (issue ? issue + ' ' : '') + reasons[i],
      ...(text && /^[A-Za-z, ]{1,64}$/.test(text) ? { quote: text } : {}),
    };
  });
}

export function explainComparison(
  data: ReturnType<typeof compareRows>,
  picked: string | undefined,
): string {
  const { metric, threshold, facts, selected } = data;
  const best = facts.find((r) => r.id === selected);
  const submitted = facts.find((r) => r.id === picked);
  if (!best || (picked && !submitted)) throw new Error('비교할 보기 누락');
  const label = {
    increase: '증가 건수',
    decline: '감소 건수',
    growth: '증가율',
    volume: '이번 기간 건수',
  }[metric];
  const calc = ({ before, after, numerator }: typeof best) => {
    if (metric === 'growth')
      return (
        '(' +
        after +
        ' − ' +
        before +
        ') ÷ ' +
        before +
        ' = ' +
        Number(((100 * numerator) / before).toFixed(4)) +
        '%'
      );
    if (metric === 'volume') return after + '건';
    return (
      (metric === 'increase'
        ? after + ' − ' + before
        : before + ' − ' + after) +
      ' = ' +
      numerator +
      '건'
    );
  };
  const reason =
    '이전 기간 ' +
    threshold +
    '건 이상인 항목끼리 ' +
    label +
    ' 기준으로 비교해요. ';
  if (submitted && submitted.id !== best.id) {
    if (!submitted.eligible)
      return (
        reason +
        submitted.id +
        '의 이전 건수는 ' +
        submitted.before +
        '건으로 기준에 못 미쳐요. 정답은 ' +
        selected +
        '예요.'
      );
    const tie =
      submitted.numerator * best.denominator ===
      best.numerator * submitted.denominator;
    return (
      reason +
      submitted.id +
      '는 ' +
      calc(submitted) +
      ', ' +
      selected +
      '는 ' +
      calc(best) +
      '. ' +
      (tie
        ? '동률일 때는 알파벳 순서가 앞선 ' + selected + '를 선택해요.'
        : '반올림 전 값이 더 큰 ' + selected + '를 선택해요.')
    );
  }
  return (
    reason +
    selected +
    '의 계산 결과가 ' +
    calc(best) +
    '로 가장 높아요. 동률은 알파벳 순으로 정해요.'
  );
}

const audit = z.object({
  ledger: z
    .array(z.tuple([id, z.enum(['BEFORE', 'AFTER']), count]))
    .min(1)
    .max(500),
  rows: table,
  text: z.string().max(32000),
});

// 승인 이력은 최초 EVENT_ID만 반영한다. 보류 뒤에 온 같은 번호도 중복이다.
export function auditLedger(raw: unknown, expected: Record<string, string>) {
  const { ledger, rows, text } = audit.parse(raw);
  const counts = new Map<string, number>();
  for (const [code, period, n] of ledger) {
    if (period === 'AFTER') counts.set(code, (counts.get(code) ?? 0) + n);
  }
  const [header, ...events] = text.trim().split(/\r?\n/);
  if (header !== 'EVENT_ID,ID,STATUS,DELTA' || counts.size !== rows.length)
    throw new Error('원장 형식 불일치');
  const seen = new Set<string>();
  for (const event of events) {
    const entry = /^([\w-]+),([A-Z]),(APPROVED|PENDING),([+-]?\d{1,7})$/.exec(
      event,
    );
    if (!entry) throw new Error('승인 이력 형식 불일치');
    const [, key, code, status, delta] = entry;
    const value = counts.get(code);
    if (value === undefined) throw new Error('원장에 없는 승인 이력');
    if (!seen.has(key) && status === 'APPROVED')
      counts.set(code, value + Number(delta));
    seen.add(key);
  }
  const facts = rows.map(([code, , shown]) => ({
    id: code,
    shown,
    confirmed: count.parse(counts.get(code)),
  }));
  const total = facts.reduce((s, r) => s + r.confirmed, 0);
  const changes = facts
    .filter((r) => r.confirmed !== r.shown)
    .map((r) => r.id + ' ' + r.shown + ' → ' + r.confirmed)
    .join(', ');
  if (String(total) !== expected.전체건수 || changes !== expected.정정내역)
    throw new Error('원장과 기준 답안 불일치');
  return { facts, total };
}

function field(value: string) {
  return value
    .trim()
    .replace(/^"([^"]*)"$/, '$1')
    .trim()
    .toUpperCase();
}

// 두 열의 순서나 헤더 유무 대신 ID별 확정값을 본다. 중복 ID와 불필요한 행은 정답으로 세지 않는다.
export function checkCsv(
  text: string,
  ledger: ReturnType<typeof auditLedger>,
  points: number,
): AssessmentCriterion {
  const rows = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => line.split(',').map(field));
  const header = rows[0] ?? [];
  const idIndex = header.findIndex((s) => s === 'ID' || s === '코드');
  const reverse = idIndex === 1 && header.length === 2;
  if (idIndex >= 0 && header.length === 2) rows.shift();
  const found = new Map<string, number | null>();
  let invalid = 0;
  for (const fields of rows) {
    const [code, value] = reverse ? [fields[1], fields[0]] : fields;
    if (fields.length !== 2 || !ledger.facts.some((r) => r.id === code)) {
      invalid++;
      continue;
    }
    found.set(
      code,
      found.has(code) || !/^\d{1,10}$/.test(value) ? null : Number(value),
    );
  }
  const incorrect = ledger.facts.filter((r) => found.get(r.id) !== r.confirmed);
  const n = ledger.facts.length;
  const matched = n - incorrect.length;
  const score = Math.floor((points * matched) / (n + invalid));
  return {
    id: 'csv',
    title: '원장 대조',
    source: 'calculation',
    points,
    score,
    detail:
      n +
      '개 ID 중 ' +
      matched +
      '개가 원장과 일치해요.' +
      (incorrect.length
        ? ' 다시 볼 ID는 ' + incorrect.map((r) => r.id).join(', ') + '예요.'
        : '') +
      (invalid
        ? ' 형식이 맞지 않거나 알 수 없는 행이 ' + invalid + '개 있어요.'
        : ''),
  };
}
