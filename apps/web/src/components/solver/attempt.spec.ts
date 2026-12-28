import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createStudio } from './solver';
import { savePracticeRecord, readPracticeRecord } from './practice-record';
import {
  getAttempt,
  openQuestions,
  saveQuestionDraft,
  finishQuestions,
  beginSampleQuestions,
} from './attempt';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

const practice = getAttempt('test', false);
const exam = getAttempt('test', true);
const record = {
  submittedAt: 100000,
  usedSeconds: 21,
  studio: createStudio(),
  answers: null,
};
const questionOptions = {
  storageId: practice.storageId,
  isSample: false,
  count: 5,
};

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
  savePracticeRecord(practice.storageId, record);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test('기존 연습 주소와 저장 키를 유지하고 시험 문답과 결과를 분리한다', () => {
  expect(practice.storageId).toBe('test');
  expect(practice.questionsHref).toBe('/problems/test/questions');
  expect(exam.questionsHref).toBe('/problems/test/questions?mode=exam');
  expect(exam.resultHref).toBe('/problems/test/result?mode=exam');
  savePracticeRecord(exam.storageId, { ...record, usedSeconds: 34 });
  expect(readPracticeRecord(practice.storageId)?.usedSeconds).toBe(21);
  expect(readPracticeRecord(exam.storageId)?.usedSeconds).toBe(34);
});

test('새로고침해도 답변 초안과 최초 제출 기준 10분 마감이 유지된다', () => {
  const initial = openQuestions(questionOptions);
  expect(initial?.deadline).toBe(700000);
  if (!initial) {
    throw new Error('문답 시작 실패');
  }
  const draft = { ...initial, current: 2, answers: ['하나', '', '셋', '', ''] };
  expect(saveQuestionDraft(questionOptions, draft)).toBe(true);
  expect(openQuestions(questionOptions)).toEqual(draft);
  expect(readPracticeRecord(practice.storageId)?.answers).toBeNull();
  expect(finishQuestions(questionOptions, draft)).toBe(true);
  expect(readPracticeRecord(practice.storageId)?.answers).toEqual(
    draft.answers,
  );
  expect(openQuestions(questionOptions)).toBeNull();
  finishQuestions(questionOptions, initial);
  expect(readPracticeRecord(practice.storageId)?.answers).toEqual(
    draft.answers,
  );
});

test('이전 제출의 초안이나 늦게 끝난 탭이 재응시 결과를 덮어쓰지 않는다', () => {
  const original = openQuestions(questionOptions);
  if (!original) {
    throw new Error('문답 시작 실패');
  }
  const old = { ...original, answers: ['이전', '', '', '', ''] };
  saveQuestionDraft(questionOptions, old);
  savePracticeRecord(practice.storageId, { ...record, submittedAt: 200000 });
  const next = openQuestions(questionOptions);
  expect(next?.answers).toEqual(['', '', '', '', '']);
  expect(next?.deadline).toBe(800000);
  expect(finishQuestions(questionOptions, old)).toBe(false);
  expect(readPracticeRecord(practice.storageId)?.answers).toBeNull();
});

test('예시 문제의 답변은 현재 탭에서만 복구하고 다시 제출하면 새로 시작한다', () => {
  const options = { ...questionOptions, isSample: true };
  beginSampleQuestions(options.storageId, 300000);
  const current = openQuestions(options);
  if (!current) {
    throw new Error('문답 시작 실패');
  }
  const draft = { ...current, answers: ['샘플', '', '', '', ''] };
  saveQuestionDraft(options, draft);
  expect(openQuestions(options)).toEqual(draft);
  expect(finishQuestions(options, draft)).toBe(true);
  expect(openQuestions(options)).toBeNull();
  beginSampleQuestions(options.storageId, 400000);
  expect(openQuestions(options)?.answers[0]).toBe('');
  expect(readPracticeRecord(practice.storageId)?.answers).toBeNull();
});

test('이전 탭에서 다시 입력해도 새로 제출한 문답 초안을 보존한다', () => {
  const before = openQuestions(questionOptions);
  if (!before) {
    throw new Error('문답 시작 실패');
  }
  savePracticeRecord(practice.storageId, { ...record, submittedAt: 200000 });
  const after = openQuestions(questionOptions);
  if (!after) {
    throw new Error('다음 문답 시작 실패');
  }
  const next = { ...after, answers: ['현재', '', '', '', ''] };
  saveQuestionDraft(questionOptions, next);
  saveQuestionDraft(questionOptions, before);
  expect(openQuestions(questionOptions)).toEqual(next);
});

test('저장에 실패해도 제출 상태로 바뀌지 않고 복구 후 재시도할 수 있다', () => {
  const session = openQuestions(questionOptions);
  if (!session) {
    throw new Error('문답 시작 실패');
  }
  const failure = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new Error('저장 실패');
  });
  expect(saveQuestionDraft(questionOptions, session)).toBe(false);
  expect(finishQuestions(questionOptions, session)).toBe(false);
  expect(readPracticeRecord(practice.storageId)?.answers).toBeNull();
  failure.mockRestore();
  expect(finishQuestions(questionOptions, session)).toBe(true);
});
