import { expect, test } from 'vitest';
import { ongoingEntries } from './assessment-session';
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
test('개발자 공채와 디자인 공채의 지원서 및 발송 이력은 분리된다', async () => {
  const { sampleScreening } = await import('./screening');
  const { generated, profiles } = sampleScreening('developers');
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
