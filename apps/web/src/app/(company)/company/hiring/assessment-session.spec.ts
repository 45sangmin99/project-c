import { expect, test } from 'vitest';
import {
  canRemind,
  canSendAt,
  encodeEntries,
  ongoingEntries,
  restoreEntries,
  type Entry,
} from './assessment-session';

test('진행 중 공고는 채점된 16명에게만 리포트가 있다', () => {
  const entries = [
    ...ongoingEntries(Array.from({ length: 39 }, (_, i) => String(i))).values(),
  ];
  expect(
    ['미응시', '응시 중', '제출 완료', '채점 완료'].map(
      (state) => entries.filter((e) => e.state === state).length,
    ),
  ).toEqual([8, 12, 3, 16]);
  expect(entries.filter((e) => 'reportIndex' in e)).toHaveLength(16);
});
const start = '2027-01-04T09:00',
  end = '2027-01-05T09:00';
const entry: Entry = { start, end, state: '미응시' };
test('응시 기간 안에 미응시자에게 한 번만 리마인드한다', () => {
  const now = Date.parse(start);
  expect(canRemind(entry, now - 1)).toBe(false);
  expect(canRemind(entry, now)).toBe(true);
  expect(canRemind({ ...entry, reminded: true }, now)).toBe(false);
  expect(canRemind({ ...entry, state: '응시 중' }, now)).toBe(false);
  expect(canRemind(entry, Date.parse(end))).toBe(false);
  expect(canSendAt(start, end, now - 1)).toBe(true);
  expect(canSendAt(end, start, now - 1)).toBe(false);
  expect(canSendAt(start, end, Date.parse(end))).toBe(false);
});
test('신규 발송 내역을 복원해도 가상의 채점 결과가 생기지 않는다', () => {
  const seed = ongoingEntries(['intern']);
  const saved = new Map(seed);
  saved.set('screen', entry);
  saved.set('other', entry);
  const restored = restoreEntries(
    encodeEntries(saved),
    seed,
    new Set(['screen']),
  );
  expect(restored.get('screen')).toEqual(entry);
  expect(restored.get('intern')?.state).toBe('채점 완료');
  expect(restored.has('other')).toBe(false);
});

test('개발자 공채와 디자인 공채의 지원서 및 발송 이력은 분리된다', async () => {
  const { sampleScreening } = await import('./screening');
  const { generated, profiles } = sampleScreening('developers', []);
  const invited = generated.filter((p) => p.stage === 'AI 평가');
  expect(invited).toHaveLength(39);
  expect(invited.every((p) => p.jobId === 'developers')).toBe(true);
  const designers = generated.filter((p) => p.jobId !== 'developers');
  expect(designers).toHaveLength(1280);
  expect(
    designers.every((p) => p.stage === '서류' && profiles.get(p.id)?.portfolio),
  ).toBe(true);
  expect(new Set(generated.map((p) => p.id)).size).toBe(generated.length);
});
