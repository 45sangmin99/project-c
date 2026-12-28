import { expect, test } from 'vitest';
import { evaluate } from './evaluate';
import { FIRST_PROMPT, type Turn } from './task';

const FIRST: Turn = {
  question: FIRST_PROMPT,
  files: ['schedule'],
  answer:
    '7월 8일 오전 2시부터 4시까지 여울페이 점검으로 결제와 환불이 잠시 중단됩니다.',
  mode: 'demo',
};
const NOTICE = FIRST.answer + ' 주문 내역은 정상적으로 조회할 수 있습니다.';

function submit(draft: string, ...additional: Turn[]) {
  return evaluate({ draft, turns: [FIRST, ...additional], opened: [] });
}

test('사용자가 보낸 첫 질문과 첫 첨부 자료부터 채점한다', () => {
  const findings = submit(FIRST.answer);
  expect(findings.map((result) => result.app)).toEqual([
    'slack',
    'files',
    'orca',
    'vsc',
  ]);
  const [request, files, ai] = findings;
  expect(request.score).toBe(20);
  expect(request.feedback).toContain('주문 내역');
  expect(files.checks[0].met).toBe(true);
  expect(files.checks[1].met).toBe(false);
  expect(ai.score).toBe(8);
});

test('추가 질문 없이 누락 조건을 직접 보완해도 반영한다', () => {
  const [request, files, ai, output] = submit(NOTICE);
  expect(request.score).toBe(25);
  expect(files.score).toBeGreaterThan(submit(FIRST.answer)[1].score);
  expect(ai.score).toBeGreaterThan(0);
  expect(ai.evidence).toContain(FIRST_PROMPT);
  expect(output.score).toBe(25);
});

test('사용자가 직접 연 자료와 후속 질문에 첨부한 자료를 구분해 기록한다', () => {
  const question = '주문 내역 조회 안내가 빠졌는지 자료와 대조해서 고쳐 줘.';
  const findings = evaluate({
    draft: NOTICE,
    opened: ['schedule', 'schedule'],
    turns: [
      FIRST,
      { ...FIRST, files: ['scope', 'draft'], question, answer: NOTICE },
    ],
  });
  expect(findings[1].evidence).toBe('점검 일정.txt · 서비스별 영향.txt');
  expect(findings[2].evidence).toContain(question);
  for (const finding of findings) {
    expect(finding.score).toBe(25);
    expect([...finding.summary].length).toBeLessThanOrEqual(43);
  }
});

test('첫 답변을 그대로 내거나 질문을 반복하는 것만으로 보완 점수를 얻지 않는다', () => {
  const vague: Turn = { ...FIRST, files: [], question: '다시 해줘'.repeat(50) };
  const [, files, ai] = submit(FIRST.answer, vague, vague);
  expect(files.score).toBe(submit(FIRST.answer)[1].score);
  expect(ai.score).toBe(8);
});

test.each([
  '7/8 02:00~04:00 여울페이 점검. 결제·환불 이용 불가, 주문 내역 조회 가능',
  '7월 8일 새벽 2~4시 결제와 환불은 하실 수 없으나 주문 내역을 확인하실 수 있습니다.',
  '07.08 오전 2시–오전 4시 결제 중지, 환불 제한. 주문내역 조회는 중단되지 않습니다.',
])('일정과 서비스별 영향 표현을 인식한다 (%s)', (draft) => {
  expect(submit(draft)[0].score).toBe(25);
});

test.each([
  '7월 8일 오후 2시부터 4시까지',
  '7월 8일 12:00~04:00',
  '7월 8일 오전 2시부터 오후 4시까지',
  '7월 8일 02:00~04:30',
  '7월 8일 2시부터 4시 30분까지',
])('실제와 다른 시각을 인정하지 않는다 (%s)', (draft) => {
  expect(submit(draft)[0].checks[1].met).toBe(false);
});

test.each([
  '7월 18일 결제와 환불은 정상 이용 가능하며 주문 내역은 이용이 불가합니다.',
  '17월 8일 결제와 환불은 중단하지 않습니다. 주문내역을 확인할 수 없습니다.',
  '결제는 중단, 환불은 불가. 결제와 환불 모두 이용 가능. 주문 내역 조회 가능하지 않음',
  '결제 환불 주문 내역',
  '결제와 환불은 제한이 없습니다. 주문 내역을 보실 수가 없어요.',
])(
  '틀린 일자, 뒤바뀐 이용 여부와 단어 나열을 인정하지 않는다 (%s)',
  (draft) => {
    expect(submit(draft)[0].score).toBe(0);
  },
);

test('편집기와 동일하게 공백과 유니코드 문자를 세고 120자를 포함한다', () => {
  const limit = NOTICE.padEnd(119, ' ') + '🔔';
  const good = submit(limit)[3];
  expect(good.score).toBe(25);
  expect(good.summary).toContain('120자');
  expect(submit(limit + ' ')[3].score).toBeLessThan(good.score);
  expect(submit('공백을 포함해 70자입니다. ' + NOTICE)[3].score).toBeLessThan(
    good.score,
  );
});

test('첫 답변이 이미 완전하면 원문과 검토해 조건을 유지한 경우도 인정한다', () => {
  const complete = { ...FIRST, answer: NOTICE };
  const verify = { ...FIRST, question: '점검 일정을 원문과 대조해 줘.' };
  const alone = evaluate({ draft: NOTICE, turns: [complete], opened: [] });
  const reviewed = evaluate({
    draft: NOTICE,
    turns: [complete, verify],
    opened: [],
  });
  expect(alone[2].score).toBe(8);
  expect(reviewed[2].score).toBe(25);
});

test('첫 응답 대기 중에 직접 작성한 공지는 첫 응답과 비교하지 않는다', () => {
  const result = evaluate({
    draft: NOTICE,
    turns: [{ ...FIRST, answer: '', mode: 'pending' }],
    opened: [],
  });
  expect(result[0].score).toBe(25);
  expect(result[2].score).toBe(8);
});

test('사용자가 질문을 보내지 않았다면 AI 협업과 자료 열람을 기록하지 않는다', () => {
  const result = evaluate({ draft: FIRST.answer, turns: [], opened: [] });
  expect(result[2].score).toBe(0);
  expect(result[1].checks.slice(0, 2).some((check) => check.met)).toBe(false);
});
