import { z } from 'zod';
import { readPracticeRecord, savePracticeRecord } from './practice-record';
import { readAnswers, saveAnswers } from '../report/submitted-answers';

export interface Attempt {
  readonly storageId: string;
  readonly isExam: boolean;
  readonly questionsHref: string;
  readonly resultHref: string;
}

export function getAttempt(problemId: string, isExam: boolean): Attempt {
  const base = '/problems/' + encodeURIComponent(problemId);
  const query = isExam ? '?mode=exam' : '';
  return {
    isExam,
    storageId: isExam ? 'exam:' + problemId : problemId,
    questionsHref: base + '/questions' + query,
    resultHref: base + '/result' + query,
  };
}

const QUESTION_MS = 10 * 60 * 1000;
const draftSchema = z.object({
  submittedAt: z.number(),
  answers: z.array(z.string()),
  current: z.number().int().nonnegative().default(0),
});
type Draft = z.infer<typeof draftSchema>;
export interface QuestionSession extends Draft {
  readonly deadline: number;
}
export interface QuestionOptions {
  readonly storageId: string;
  readonly isSample: boolean;
  readonly count: number;
}

function draftKey(storageId: string): string {
  return 'project-c:questions:' + storageId;
}

function storage(isSample: boolean): Storage {
  return isSample ? sessionStorage : localStorage;
}

// 예시 문제는 제출 기록 API가 없어서 현재 탭에 시작 시각만 남긴다.
export function beginSampleQuestions(
  storageId: string,
  submittedAt: number,
): boolean {
  return saveQuestionDraft(
    { storageId, isSample: true },
    { submittedAt, answers: [], current: 0 },
  );
}

export function saveQuestionDraft(
  { storageId, isSample }: Pick<QuestionOptions, 'storageId' | 'isSample'>,
  { submittedAt, answers, current }: Draft,
): boolean {
  try {
    const saved = loadDraft({ storageId, isSample });
    if (saved && saved.submittedAt > submittedAt) {
      return false;
    }
    storage(isSample).setItem(
      draftKey(storageId),
      JSON.stringify({ submittedAt, answers, current }),
    );
    return true;
  } catch {
    return false;
  }
}

function loadDraft({
  storageId,
  isSample,
}: Pick<QuestionOptions, 'storageId' | 'isSample'>): Draft | null {
  try {
    const raw = storage(isSample).getItem(draftKey(storageId));
    return raw ? draftSchema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

// 제출물 전체를 키 입력마다 다시 쓰지 않는다. 새 제출에는 이전 초안을 붙이지 않는다.
export function openQuestions(
  options: QuestionOptions,
): QuestionSession | null {
  const { storageId, isSample, count } = options;
  const record = isSample ? null : readPracticeRecord(storageId);
  const draft = loadDraft(options);
  if (!isSample && (!record || record.answers)) {
    return null;
  }
  if (isSample && !draft && readAnswers(storageId)) {
    return null;
  }
  const submittedAt = record?.submittedAt ?? draft?.submittedAt ?? Date.now();
  const saved =
    draft?.submittedAt === submittedAt && draft.answers.length === count
      ? draft
      : null;
  const answers = saved?.answers ?? Array.from({ length: count }, () => '');
  const current = saved && saved.current < count ? saved.current : 0;
  return { submittedAt, deadline: submittedAt + QUESTION_MS, answers, current };
}

export function finishQuestions(
  options: QuestionOptions,
  session: QuestionSession,
): boolean {
  const { storageId, isSample } = options;
  const { submittedAt, answers } = session;
  if (isSample) {
    const current = loadDraft(options);
    if (current && current.submittedAt !== submittedAt) {
      return false;
    }
    if (!current && readAnswers(storageId)) {
      return true;
    }
    if (!saveAnswers(storageId, answers)) {
      return false;
    }
  } else {
    const record = readPracticeRecord(storageId);
    if (!record || record.submittedAt !== submittedAt) {
      return false;
    }
    if (record.answers) {
      return true;
    }
    if (!savePracticeRecord(storageId, { ...record, answers })) {
      return false;
    }
  }
  try {
    storage(isSample).removeItem(draftKey(storageId));
  } catch {
    // 최종 답변을 저장했으므로 임시 데이터 삭제 실패로 제출을 반복하지 않는다.
  }
  return true;
}
