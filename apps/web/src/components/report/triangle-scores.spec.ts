import { describe, expect, it } from 'vitest';
import { hiringAxes, practiceAxes } from './triangle-scores';

const report = {
  skills: ['설계', '결과물', '검증', '이해도', '소통', '리소스 활용'],
  points: [10, 24, 23, 7.5, 23, 7.5],
  weights: [10, 24, 23, 10, 23, 10],
  task: { criteria: [] },
};

describe('평가 삼각형', () => {
  it('95점 예시의 항목별 배점을 유지하고 축별 득점률을 표시한다', () => {
    expect(hiringAxes(report)).toEqual({ 기술: 100, 의도: 96, 인지: 75 });
    expect(report.points.reduce((a, b) => a + b, 0)).toBe(95);
  });
  it('문제에 지정한 축을 우선하고 미배점과 실제 0점을 구분한다', () => {
    expect(
      hiringAxes({
        ...report,
        points: [0, 24, 0, 0, 0, 0],
        task: { criteria: [{ skill: '결과물', axis: '의도' }] },
      }),
    ).toEqual({ 기술: null, 의도: 27, 인지: 0 });
  });
  it('연습 결과의 세부 점수는 각 100점 만점으로 묶는다', () => {
    expect(
      practiceAxes({
        설계: 100,
        결과물: 90,
        검증: 80,
        이해도: 70,
        소통: 60,
        '리소스 활용': 40,
      }),
    ).toEqual({ 기술: 90, 의도: 70, 인지: 70 });
  });
});
