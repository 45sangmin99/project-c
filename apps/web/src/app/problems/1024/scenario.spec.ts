import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getOperatorReply } from '../../operator-reply';
import { getAccounts, RESOURCES, respondToRequest } from './scenario';
import { evaluate, INITIAL_WORK, reviewSchema } from './session';

const resources = RESOURCES.map((resource) => ({
  ...resource,
  content: readFileSync(
    new URL('../../../../public/game-ops/' + resource.file, import.meta.url),
    'utf8',
  ),
}));
const scenario = {
  template: readFileSync(
    new URL('./investigation.html', import.meta.url),
    'utf8',
  ),
  resources,
  accounts: getAccounts(resources),
};

describe('게임 어뷰징 조사 도구', () => {
  it('메신저에서 추가로 질문했을 때 교대 근무 상황을 알려 준다', () => {
    const reply = getOperatorReply('오늘 손이 많이 간 신고가 있었나요?');
    expect(reply).toContain('루나');
    expect(getOperatorReply('왜 다시 확인하셨나요?', reply)).toContain('메모');
  });
  it('공개 자료에서 집계한 값으로 대답한다', () => {
    const luna = scenario.accounts.find((account) => account.name === '루나');
    expect(luna).toMatchObject({
      count: 86,
      unique: 4,
      total: 1200,
      auto: 1180,
    });
    const sand = scenario.accounts.find((account) => account.name === '모래');
    expect(sand?.senders).toBe(27);
    const response = respondToRequest({
      question: '루나의 기록을 요약해 줘',
      source: '',
      attachment: 'combat.csv',
      scenario,
    });
    expect(response.text).toContain('20분');
  });
  it('실행할 문서에 자료를 포함하고 정렬 기준을 수정할 때 직접 작성한 내용은 유지한다', () => {
    const first = respondToRequest({
      question:
        '전투 기록과 거래 내역을 볼 수 있는 웹앱을 만들어 줘. 신고 건수 순으로 보여 줘.',
      source: '',
      scenario,
    });
    expect(first.source).toContain('"sort":"reports"');
    expect(first.source).toContain('루나');
    const custom = first.source + '<!-- 직접 편집 -->';
    const second = respondToRequest({
      question:
        '신고자는 한 번만 세고 자동 사냥은 제외해 줘. 신규 송금자가 많은 순으로 정렬해 줘.',
      source: custom,
      scenario,
    });
    expect(second.source).toContain(
      '{"sort":"senders","unique":true,"manual":true}',
    );
    expect(second.source).toContain('<!-- 직접 편집 -->');
    expect(
      respondToRequest({
        question: '신고 건수순으로 수정',
        source: '<h1>내 앱</h1>',
        scenario,
      }).source,
    ).toBeUndefined();
  });
  it('65점 미통과 결과에 항목별 점수와 누락된 기록을 표시한다', () => {
    const grade = evaluate({
      ...INITIAL_WORK,
      preview: '<h1>조사 도구</h1>',
      notes: 'AI가 만든 목록을 원본과 대조했다.',
      answers: ['조사 이력 공유', '목록 구현', '반복 신고'],
      submitted: true,
    });
    expect(grade).toMatchObject({
      score: 65,
      passed: false,
      parts: [
        {
          points: 20,
          max: 40,
          detail: expect.stringContaining('사유를 함께 남긴 기록 없음'),
        },
        {
          points: 15,
          max: 30,
          detail: expect.stringContaining('담당자와 대화한 기록 없음'),
        },
        { points: 30, max: 30, detail: '3문항 중 3문항에 답변' },
      ],
    });
  });
  it('통과 기준인 70점도 통과로 판정한다', () => {
    const grade = evaluate({
      ...INITIAL_WORK,
      preview: '<h1>조사 도구</h1>',
      reviews: [{ id: 'U731', status: '검토 보류', note: '거래 내역 확인' }],
      answers: ['조사 이력 공유', '목록 구현', '반복 신고'],
      submitted: true,
    });
    expect(grade).toMatchObject({ score: 70, passed: true });
  });
  it('검토 상태와 사유를 남긴 경우에만 검토 점수를 반영한다', () => {
    const review = reviewSchema.parse({
      id: 'U731',
      status: '검토 보류',
      note: '길드 정산인지 확인',
    });
    expect(evaluate({ ...INITIAL_WORK, reviews: [review] }).score).toBe(20);
    expect(
      evaluate({ ...INITIAL_WORK, reviews: [{ ...review, note: '  ' }] }).score,
    ).toBe(0);
    expect(evaluate(INITIAL_WORK).passed).toBe(false);
  });
});
