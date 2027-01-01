import { expect, test } from 'vitest';
import { createRecordHref } from '../proctoring/record-href';
import { addOrigins, findReturn, toSearchParams } from './return-path';

const opening = { id: 'job', organizationId: 'org', title: '백엔드 개발자' };
const OPENING = {
  href: '/company/hiring?org=org&job=job',
  label: '백엔드 개발자',
};

function goBack(href: string) {
  return findReturn(
    new URL(href, 'http://localhost').searchParams,
    'exam',
    opening,
  );
}

test('공고에서 현황판을 거쳐 기록까지 가면 온 길을 거꾸로 되돌아간다', () => {
  const record = addOrigins(createRecordHref('exam', 'kim', 'window-left:1'), [
    'monitor',
  ]);
  expect(record).toBe(
    '/company/exams/exam/applicants/kim/proctoring?scene=window-left%3A1&from=monitor',
  );

  const monitor = goBack(record);
  expect(monitor).toEqual({
    href: '/company/exams/exam/monitor',
    label: '감독 현황판',
  });
  expect(goBack(monitor.href)).toEqual(OPENING);
  expect(goBack(createRecordHref('exam', 'kim'))).toEqual(OPENING);
});

test('평가 기록에서 현황판을 거쳐 갔으면 공고가 있어도 평가 기록으로 돌아간다', () => {
  const monitor = goBack('/r?from=exams&from=monitor');
  expect(monitor.href).toBe('/company/exams/exam/monitor?from=exams');
  expect(goBack(monitor.href)).toEqual({
    href: '/company/exams?exam=exam#exam',
    label: '평가 기록',
  });
});

test('역량 비교를 거쳐 가면 보던 탭과 검색 조건을 지킨다', () => {
  const compare = goBack('/r?tab=closed&q=ab&from=exams&scene=x&from=compare');
  expect(compare).toEqual({
    href: '/company/exams/exam/compare?tab=closed&q=ab&exam=exam&from=exams',
    label: '지원자 역량 비교',
  });
  expect(goBack(compare.href).href).toBe(
    '/company/exams?tab=closed&q=ab&exam=exam#exam',
  );
});

test('공고에 연결하지 않은 평가는 평가 기록으로 가고, 모르는 값은 무시한다', () => {
  expect(findReturn(new URLSearchParams(), 'exam', null).href).toBe(
    '/company/exams?exam=exam#exam',
  );
  expect(goBack('/r?from=https://example.com')).toEqual(OPENING);
});

test('서버가 받은 주소의 값은 되풀이한 것까지 순서대로 옮긴다', () => {
  expect(
    toSearchParams({
      from: ['exams', 'monitor'],
      tab: 'open',
      q: undefined,
    }).toString(),
  ).toBe('from=exams&from=monitor&tab=open');
});
