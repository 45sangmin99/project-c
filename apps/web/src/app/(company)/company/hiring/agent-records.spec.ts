import { expect, it } from 'vitest';
import { applicationSections, createRecordMatcher } from '@project-c/contracts';
import { literalRecords, resolveFilter } from './agent-records';

it('지원서에는 지원자가 작성한 항목만 포함하며 언어 이름은 단어 단위로 대조한다', () => {
  const sections = applicationSections(
    {
      name: '비공개',
      rows: [
        {
          label: 'JavaScript',
          body: '유통 서비스',
          reason: '검색 자료',
          points: 10,
        },
      ],
    },
    '장바구니 API\n상품   조회',
  );
  expect(sections).toEqual([
    'JavaScript · 유통 서비스',
    '장바구니 API',
    '상품   조회',
  ]);
  expect(createRecordMatcher({ terms: [['Java']] })(sections).matched).toBe(
    false,
  );
  expect(createRecordMatcher({ terms: [['검색']] })(sections).matched).toBe(
    false,
  );
  const filter = {
    terms: [['상품조회'], ['javascript', 'Java']],
    exclude: ['분석'],
  };
  expect(createRecordMatcher(filter)(sections).matched).toBe(true);
  expect(createRecordMatcher(filter)([...sections, '분석']).matched).toBe(
    false,
  );
});
it('검색어를 동시에 요구하거나 일부만 제외하면 그 관계를 지킨다', () => {
  expect(
    literalRecords('Kotlin과 PostgreSQL을 모두 써본 사람 찾아줘')?.terms,
  ).toEqual([['Kotlin'], ['PostgreSQL']]);
  expect(
    literalRecords('Kotlin 또는 PostgreSQL을 사용한 사람 찾아줘')?.terms,
  ).toEqual([['Kotlin', 'PostgreSQL']]);
  expect(
    literalRecords('React는 써봤지만 TypeScript는 제외해서 찾아줘'),
  ).toMatchObject({ terms: [['React']], exclude: ['TypeScript'] });
});
it('실적 숫자와 실제 수행한 근거를 단순 날짜 또는 계획과 구분한다', () => {
  const measured = createRecordMatcher({ terms: [], evidence: 'measured' });
  expect(measured(['10월 12일 지원']).matched).toBe(false);
  expect(measured(['서점 8곳에 배포']).matched).toBe(true);
  const change = createRecordMatcher({ terms: [], evidence: 'change' });
  expect(change(['서점 8곳에 배포']).matched).toBe(false);
  expect(change(['비용 25% 절감']).matched).toBe(true);
  expect(change(['3시간에서 20분으로 단축']).matched).toBe(true);
  const match = createRecordMatcher({ terms: [['배포']], performed: true });
  expect(match(['배포할 계획입니다.']).matched).toBe(false);
  expect(match(['배포는 하지 않았어요.']).matched).toBe(false);
  expect(match(['배포했습니다. 추가 검증은 하지 않았어요.']).lines).toEqual([
    '배포했습니다.',
  ]);
});
it('모델이 사용자가 요구하지 않은 수치 조건이나 제외 조건을 붙여도 적용하지 않는다', () => {
  const q = '주문과 결제 오류를 다뤄본 인턴 경험이 있는 사람';
  const search = resolveFilter(q, q, {
    terms: [['주문', '결제', '오류', '인턴 경험']],
    exclude: ['모바일'],
    evidence: 'change',
  });
  expect(search?.terms).toEqual([['주문'], ['결제'], ['오류'], ['인턴']]);
  expect(search?.evidence).toBeUndefined();
  expect(search?.exclude).toBeUndefined();
});

it('모델이 단어를 누락하거나 옵션을 만들어도 명시한 조건은 같게 유지한다', () => {
  for (const question of [
    '주문과 결제 오류를 다뤄본 인턴 경험이 있는 사람 찾아줘',
    '배치 작업으로 집계 시간을 줄인 사람 있나?',
  ]) {
    const direct = literalRecords(question);
    expect(direct?.terms.length).toBeGreaterThan(3);
    for (const terms of [[], [['인턴']], [['업무', '환불']]]) {
      expect(resolveFilter(question, question, { terms })).toEqual(direct);
    }
  }
  expect(
    literalRecords('안드로이드 앱을 개발한 경험이 있는 사람')?.terms,
  ).toEqual([['안드로이드'], ['앱'], ['개발']]);
});
