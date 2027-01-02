import { describe, expect, it } from 'vitest';
import {
  idAnswerIssue,
  type AssessmentType,
  type GenerationDetail,
} from '@project-c/contracts';
import {
  questionCount,
  parseResponseFiles,
  responseFiles,
  toAssessmentSheet,
} from './assessment-sheet';

const choice = '올바른 절차는?\r\n① 저장\r\n  ② 검증\r\n③ 배포\r\n④ 삭제';
function example(
  assessment: AssessmentType,
  questions: string[],
  submission: string,
): GenerationDetail {
  return {
    id: 'e297ee82-9952-4701-ac81-308f19cba9ab',
    title: '검수 연습',
    revision: 1,
    state: 'PASSED',
    error: null,
    published: null,
    created: '2026-12-31',
    prompt: '출제자만 볼 수 있는 요청',
    parent: null,
    report: null,
    draft: {
      kind: 'audit',
      assessment,
      candidate: {
        title: '검수 연습',
        background: '자료를 대조하세요.',
        minutes: 10,
        level: '초급',
        rules: [],
        materials: '',
        columns: [],
        rows: [],
        questions,
        submission,
      },
      instructor: {
        answer: { '1번': '비공개 정답' },
        example: '해설',
        interview: [],
        rubric: [],
      },
      trace: [{ name: '검수 작업' }],
    },
  };
}

describe('생성 문제 풀이 화면', () => {
  it.each([
    ['knowledge', ['1', '', '3'], ''],
    ['application', ['3', '두 번째\n근거', '세 번째 결론'], ''],
    ['professional', ['정정 사유'], 'A,2\nB,4'],
  ] as const)(
    '%s에서 새로고침해도 답안 순서와 내용이 같다',
    (kind, values, csv) => {
      const sheet = toAssessmentSheet(
        example(
          kind,
          [choice, choice, choice],
          csv ? 'report.md, corrected.csv' : '답안',
        ),
      );
      expect(
        parseResponseFiles(sheet, responseFiles(sheet, [...values], csv)),
      ).toEqual({ values, csv });
    },
  );
  it('지식 문항의 보기를 분리하고 출제용 데이터는 전송하지 않는다', () => {
    const sheet = toAssessmentSheet(
      example('knowledge', [choice, choice, choice], 'answers.txt'),
    );
    expect(sheet.questions.map((q) => q.choices.length)).toEqual([4, 4, 4]);
    expect(sheet.questions[0].choices).toEqual([
      '저장',
      '검증',
      '배포',
      '삭제',
    ]);
    expect(JSON.stringify(sheet)).not.toMatch(
      /비공개 정답|해설|검수 작업|출제자만/,
    );
    expect(responseFiles(sheet, ['1', '2', '3'])).toEqual([
      { path: 'answers.txt', text: '1\n2\n3' },
    ]);
  });
  it('보기 일부가 빠지면 잘못된 문항으로 렌더링하지 않는다', () => {
    expect(() =>
      toAssessmentSheet(
        example('knowledge', [choice, '보기 없음', choice], 'answers.txt'),
      ),
    ).toThrow('객관식 보기');
  });
  it('활용평가에서는 첫 선택과 두 주관식 답안을 순서대로 보존한다', () => {
    const detail = example(
      'application',
      [choice, '근거는?', '출처는?'],
      'report.md',
    );
    detail.attachments = [{ path: 'brief.pdf', body: 'YWJj' }];
    const sheet = toAssessmentSheet(detail);
    expect(questionCount(sheet)).toBe(3);
    expect(sheet.questions.map((q) => q.choices.length)).toEqual([4, 0, 0]);
    expect(sheet.files).toEqual(detail.attachments);
    expect(responseFiles(sheet, ['2', '조건 대조', '문서 1쪽'])[0].text).toBe(
      '## 1번\n2\n\n## 2번\n조건 대조\n\n## 3번\n문서 1쪽',
    );
  });
  it('단답형 형식과 입력 순서를 보존하고 정답과 무관하게 형식 오류만 안내한다', () => {
    const detail = example(
      'application',
      [choice, 'ID 하나', 'ID 목록'],
      '대문자로 입력',
    );
    detail.draft!.candidate.answerFormat = 'id-list-v1';
    const sheet = toAssessmentSheet(detail);
    expect(sheet.answerFormat).toBe('id-list-v1');
    const values = ['3', 'D', 'B,D,F'];
    expect(
      parseResponseFiles(sheet, responseFiles(sheet, values)).values,
    ).toEqual(values);
    expect(idAnswerIssue('X', false)).toBe('');
    expect(idAnswerIssue('X,Z', true)).toBe('');
    expect(idAnswerIssue('a', false)).toContain('대문자');
    expect(idAnswerIssue('X,Z', false)).toContain('한 개');
    expect(idAnswerIssue('X, Z', true)).toContain('공백');
    expect(idAnswerIssue('Z,X', true)).toContain('오름차순');
    expect(idAnswerIssue('X,X', true)).toContain('한 번만');
  });
  it('전문평가의 요구사항은 단일 과제로 표시하고 요청된 경우에만 정정표를 추가한다', () => {
    const sheet = toAssessmentSheet(
      example(
        'professional',
        ['조사', '수정', '검증'],
        'report.md, corrected.csv',
      ),
    );
    expect(questionCount(sheet)).toBe(1);
    expect(sheet.questions).toHaveLength(3);
    expect(responseFiles(sheet, ['결론'], 'A,12')).toEqual([
      { path: 'report.md', text: '결론' },
      { path: 'corrected.csv', text: 'A,12' },
    ]);
    expect(
      responseFiles({ ...sheet, submission: 'report.md' }, ['결론']),
    ).toHaveLength(1);
  });
});
