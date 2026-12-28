import { describe, expect, it } from 'vitest';
import { createExample, exampleAttempts } from '../assessment/examples';
import { scoreAssessment } from '../assessment/scoring';
import {
  analyzeExpectation,
  buildTraceTree,
  formatElapsed,
  linkedTraces,
  prepareInterview,
  reviewResults,
  selectFindings,
  visibleTraces,
} from './analysis';

const assessment = createExample(new Date('2026-12-29T01:00:00Z'));
const [attempt, pending] = exampleAttempts(assessment);
const score = scoreAssessment(assessment, attempt.results);
const expectation = assessment.expectations[0];
const focus = score.items.find((item) =>
  item.criterion.expectationIds.includes(expectation.id),
)!;

describe('인재상과 판정 근거', () => {
  it('기대 행동에 연결된 항목만 모으고, 보류·제외를 미충족과 구별한다', () => {
    const givenRate = (rate: typeof focus.result.rate) => ({
      ...focus,
      result: { ...focus.result, rate },
    });
    expect(analyzeExpectation(expectation, [givenRate(100)]).label).toBe(
      '부합',
    );
    expect(
      analyzeExpectation(expectation, [givenRate(100), givenRate(0)]).label,
    ).toBe('부분 부합');
    expect(analyzeExpectation(expectation, [givenRate(0)]).label).toBe(
      '미부합',
    );
    expect(
      analyzeExpectation(expectation, [givenRate(100), givenRate('pending')])
        .label,
    ).toBe('판정 보류');
    expect(
      analyzeExpectation(expectation, [givenRate('not-applicable')]).label,
    ).toBe('해당 없음');
    expect(analyzeExpectation(expectation, []).label).toBe('판정 보류');
  });

  it('핵심 장면은 중점 역량을 우선하며 미충족을 후속 질문으로 연결한다', () => {
    const { strength, gap, followUp } = selectFindings(
      score.items,
      assessment.focusSkills,
    );
    expect(strength?.criterion.skill).toBe('검증');
    expect(gap?.criterion.skill).toBe('소통');
    expect(followUp).toBe(gap);
    const evidence = linkedTraces(attempt.traces, [gap!]);
    expect(prepareInterview(gap!, evidence).question).toContain(
      evidence[0].output,
    );
    expect(prepareInterview(gap!, evidence).reasoning).toBe(
      gap?.result.reasoning,
    );
  });

  it('질문에 도구 결과를 지원자의 발언으로 인용하지 않는다', () => {
    const tool = attempt.traces.find((trace) => trace.actor === 'tool')!;
    expect(prepareInterview(focus, [tool]).question).not.toContain(tool.output);
    expect(
      linkedTraces([{ ...tool, problemId: 'unrelated' }], score.items),
    ).toEqual([]);
  });

  it('사유를 입력한 판정만 저장하고 보류 항목을 모두 해결했을 때 총점이 생긴다', () => {
    expect(
      scoreAssessment(assessment, pending.results).total.points,
    ).toBeNull();
    const reviewed = pending.results.reduce(
      (results, item) =>
        reviewResults(results, {
          ...item,
          rate: 75,
          reasoning: '  원본 확인  ',
        }),
      pending.results,
    );
    expect(reviewed[0].reasoning).toBe('원본 확인');
    expect(scoreAssessment(assessment, reviewed).total.points).toBeCloseTo(75);
    expect(pending.results[0].rate).toBe('pending');
    expect(reviewResults([], reviewed[0])).toEqual([reviewed[0]]);
    expect(() =>
      reviewResults([], { ...reviewed[0], reasoning: '  ' }),
    ).toThrow('사유');
  });
});

describe('지원자 작업 기록', () => {
  it('입력 순서와 무관하게 부모 아래 하위 기록을 시간순으로 배치한다', () => {
    const traces = [...attempt.traces].reverse();
    const rows = buildTraceTree(traces);
    const root = rows.findIndex((row) => row.trace.id === 'verify');
    expect(
      rows.slice(root, root + 3).map(({ trace, depth }) => [trace.id, depth]),
    ).toEqual([
      ['verify', 0],
      ['count', 1],
      ['fix', 1],
    ]);
    expect(formatElapsed(attempt.startedAt, rows[root].trace.timestamp)).toBe(
      '19:42',
    );
  });

  it('선택한 부모의 하위 기록만 접고 다음 작업은 계속 표시한다', () => {
    const rows = buildTraceTree(attempt.traces);
    const visible = visibleTraces(rows, new Set(['verify']));
    const ids = visible.map((row) => row.trace.id);
    expect(ids).not.toContain('count');
    expect(ids).not.toContain('fix');
    expect(ids).toContain('verify');
    expect(ids).toContain('final');
    expect(visibleTraces(rows, new Set())).toEqual(rows);
  });

  it('누락된 부모, 다른 문제, 순환 참조가 있어도 각 기록을 한 번만 표시한다', () => {
    const trace = attempt.traces[0];
    const rows = buildTraceTree([
      { ...trace, id: 'a', parentId: 'b' },
      { ...trace, id: 'b', parentId: 'a' },
      { ...trace, id: 'c', parentId: 'absent' },
      { ...trace, id: 'd', parentId: 'c', problemId: 'another' },
    ]);
    expect(rows.map((row) => row.trace.id).sort()).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(rows.filter((row) => row.depth === 0)).toHaveLength(3);
  });
});
