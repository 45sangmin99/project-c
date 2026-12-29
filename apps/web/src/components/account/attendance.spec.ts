import { expect, test } from 'vitest';
import { attendanceYear, koreanDate, recordVisit, shade } from './attendance';

test('한국 자정을 지난 이용 시간은 두 날짜에 나눠 저장한다', () => {
  const midnight = Date.parse('2026-12-31T15:00:00Z');
  expect(koreanDate(new Date(midnight))).toBe('2027-01-01');
  const log = recordVisit({}, midnight - 4000, midnight + 6000);
  expect(log).toEqual({ '2026-12-31': 4000, '2027-01-01': 6000 });
  const next = recordVisit(log, midnight + 6000, midnight + 12_000);
  expect(next['2027-01-01']).toBe(12_000);
  expect(attendanceYear('2027-01-01', next)).toMatchObject({
    total: 2,
    current: 2,
    longest: 2,
  });
});

test('방문 즉시 출석하며 새로고침은 중복으로 세지 않는다', () => {
  const now = Date.parse('2026-12-29T01:30:00Z');
  const log = recordVisit(recordVisit({}, now, now), now, now);
  const year = attendanceYear('2026-12-29', log);
  expect(year.total).toBe(1);
  expect(year.days.at(-1)?.minutes).toBe(0);
});

test('접속 직후와 30분, 1시간, 3시간, 5시간 경계에서 잔디 색이 달라진다', () => {
  expect([null, 0, 29, 30, 59, 60, 179, 180, 299, 300, 301].map(shade)).toEqual(
    [0, 'visit', 'visit', 1, 1, 2, 2, 3, 3, 4, 4],
  );
});

test('윤일을 포함한 최근 365일에서 현재와 최장 연속 출석을 구분한다', () => {
  const now = Date.parse('2024-03-02T00:30:00+09:00');
  const log = recordVisit(
    { '2023-03-03': 1, '2024-02-27': 1, '2024-02-28': 1, '2024-02-29': 1 },
    now,
    now,
  );
  expect(log).not.toHaveProperty('2023-03-03');
  const year = attendanceYear('2024-03-02', log);
  expect(year.days).toHaveLength(365);
  expect(year.days[0].date).toBe('2023-03-04');
  expect(year.days.at(-1)).toMatchObject({
    date: '2024-03-02',
    weekday: 6,
    week: 52,
  });
  expect(year).toMatchObject({ total: 4, longest: 3, current: 1 });
});
