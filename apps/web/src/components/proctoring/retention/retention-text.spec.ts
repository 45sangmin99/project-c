import { expect, test } from 'vitest';
import { describeFiles } from './retention-text';

const at = (time: string) => Date.parse(`${time}+09:00`);
const kept = {
  status: 'kept',
  expiresAt: '2027-01-09T00:30:00.000Z',
} as const;

test('폐기하기 전에는 며칠 뒤 언제 폐기하는지 적는다', () => {
  expect(describeFiles(kept, at('2026-12-26T09:30:00'))).toBe(
    '영상과 사진은 14일 뒤인 2027년 1월 9일에 폐기합니다.',
  );
  // 24시간이 남지 않았어도 날짜가 다르면 하루 뒤다.
  expect(describeFiles(kept, at('2027-01-08T23:00:00'))).toContain('1일 뒤인');
  expect(describeFiles(kept, at('2027-01-09T00:10:00'))).toBe(
    '영상과 사진은 오늘(2027년 1월 9일) 폐기합니다.',
  );
});

test('폐기한 뒤에는 언제 왜 폐기했는지 적는다', () => {
  // 한국 시각으로는 다음 날이다.
  const deletedAt = '2027-01-08T15:30:00.000Z';
  expect(
    describeFiles({ status: 'deleted', reason: 'expired', deletedAt }, 0),
  ).toBe(
    '영상과 사진은 2027년 1월 9일에 폐기했습니다. 보관 기간 14일이 지났습니다.',
  );
  expect(
    describeFiles({ status: 'deleted', reason: 'reviewed', deletedAt }, 0),
  ).toBe(
    '영상과 사진은 2027년 1월 9일에 폐기했습니다. 담당자가 검토를 완료했습니다.',
  );
  expect(describeFiles({ status: 'deleting', reason: 'reviewed' }, 0)).toMatch(
    /폐기하고 있어 볼 수 없습니다. 담당자가 검토를 완료했습니다/,
  );
});
