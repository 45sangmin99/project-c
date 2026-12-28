import {
  canRequestPublish,
  listReviewPlaces,
  type ProblemContentRecord,
} from '@project-c/contracts';
import { expect, test } from 'vitest';
import type { ReturnedProblem } from './authored-problem';
import { findChecks } from './content-checks';
import { findMissingFields, getPlaceFieldId } from './missing-fields';
import { getProgress } from './progress';

const CONTENT: ProblemContentRecord = {
  title: '점심 식수 맞추기',
  client: '영양사',
  scene: '날마다 점심을 준비합니다.',
  request: '몇 인분을 준비할지 알려 주세요.',
  timeLimitMinutes: 90,
  difficulty: '보통',
  conditions: [{ id: 3, topic: '휴일, 휴가', answer: '적게 와요.' }],
  starterFiles: [],
  hiddenFiles: [
    { kind: 'data', path: 'hidden/a.csv', description: '' },
    { kind: 'correct', path: 'examples/correct/a.js', description: '' },
    { kind: 'wrong', path: 'examples/wrong/a.js', description: '' },
  ],
};

const canRequestOnScreen = (content: ProblemContentRecord): boolean =>
  findMissingFields(content).length === 0 &&
  findChecks(content).every(({ status }) => status !== 'failed');

test('화면에서 신청할 수 있는 문제와 서버가 받는 문제가 같다', () => {
  expect(canRequestPublish(CONTENT)).toBe(true);
  expect(canRequestOnScreen(CONTENT)).toBe(true);
  const [condition] = CONTENT.conditions;
  const rejected: readonly Partial<ProblemContentRecord>[] = [
    { title: ' ' },
    { client: '' },
    { scene: '' },
    { request: '\n' },
    { timeLimitMinutes: null },
    { difficulty: null },
    { conditions: [] },
    { conditions: [{ ...condition, topic: '' }] },
    { conditions: [{ ...condition, answer: ' ' }] },
    { conditions: [{ ...condition, topic: '휴일, 규칙' }] },
    ...CONTENT.hiddenFiles.map((removed) => ({
      hiddenFiles: CONTENT.hiddenFiles.filter((file) => file !== removed),
    })),
  ];
  for (const change of rejected) {
    const content = { ...CONTENT, ...change };
    const name = JSON.stringify(change);
    expect(canRequestPublish(content), name).toBe(false);
    expect(canRequestOnScreen(content), name).toBe(false);
  }
});

test('관리자가 고를 수 있는 모든 항목에 옮겨 갈 입력이 있다', () => {
  const places = listReviewPlaces(CONTENT);
  const fieldIds = places.map(({ place }) => getPlaceFieldId(place));
  expect(fieldIds).not.toContain(undefined);
  expect(new Set(fieldIds).size).toBe(places.length);
  expect(getPlaceFieldId('condition-3')).toBe('condition-3-topic');
  expect(getPlaceFieldId('없는 항목')).toBeUndefined();
});

test('돌려받은 문제는 고친 다음에만 다시 신청할 수 있다', () => {
  const problem: ReturnedProblem = {
    id: 'problem',
    state: 'returned',
    content: CONTENT,
    checks: findChecks(CONTENT),
    returnedAt: '12월 29일',
    hasEdits: false,
    notes: [{ place: 'title', label: '문제 이름', text: '', ask: '' }],
  };
  const isBlocked = (hasEdits: boolean, isUnchanged: boolean): boolean =>
    getProgress({
      problem: { ...problem, hasEdits },
      requestedAt: null,
      missingFields: [],
      checks: problem.checks,
      conditions: CONTENT.conditions,
      isUnchanged,
    }).blockedReason !== null;
  expect(isBlocked(false, true)).toBe(true);
  expect(isBlocked(false, false)).toBe(false);
  // 고쳐서 저장한 뒤 화면을 다시 열어도 신청할 수 있다.
  expect(isBlocked(true, true)).toBe(false);
});
