import { z } from 'zod';
import { choiceMarks, type AssessmentCriterion } from '@project-c/contracts';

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
export function compareRows(raw: unknown, key: string) {
  const { metric, threshold, rows } = comparison.parse(raw);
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
  const best = facts
    .filter((row) => row.eligible)
    .sort(
      (a, b) =>
        b.numerator * a.denominator - a.numerator * b.denominator ||
        a.id.localeCompare(b.id),
    )[0];
  if (!best || key.slice(2).trim() !== best.id)
    throw new Error('수치와 정답표 불일치');
  return { metric, threshold, facts, selected: best.id };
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
