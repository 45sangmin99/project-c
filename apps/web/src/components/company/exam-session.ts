import { useSyncExternalStore } from 'react';
import type { CompanyExam } from './exam';
import type { ExamDraft } from './exam-draft';

// 시험 API가 생기면 이 파일을 지운다. 그때까지 저장한 초안과 만든 시험을 브라우저의 메모리에만
// 두어 화면을 옮겨 다녀도 남게 한다. 새로고침하면 사라진다.

interface ExamSession {
  /** 최근에 저장한 초안이 맨 앞에 온다. */
  readonly drafts: readonly ExamDraft[];
  readonly createdExams: readonly CompanyExam[];
  /** 시험 목록을 열었을 때 한 번 보여 줄 문구 */
  readonly notice: string | null;
}

const EMPTY_SESSION: ExamSession = {
  drafts: [],
  createdExams: [],
  notice: null,
};

let session = EMPTY_SESSION;
let lastExamNumber = 0;
const listeners = new Set<() => void>();

function updateSession(changes: Partial<ExamSession>): void {
  session = { ...session, ...changes };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useExamSession(): ExamSession {
  return useSyncExternalStore(
    subscribe,
    () => session,
    () => EMPTY_SESSION,
  );
}

export function createExamId(): string {
  lastExamNumber += 1;
  return `new-${lastExamNumber}`;
}

export function saveDraft(draft: ExamDraft): void {
  updateSession({
    drafts: [draft, ...session.drafts.filter(({ id }) => id !== draft.id)],
  });
}

/** 초안으로 만든 시험은 초안과 id가 같다. 만든 뒤에는 초안을 지운다. */
export function addExam(exam: CompanyExam, notice: string): void {
  updateSession({
    drafts: session.drafts.filter(({ id }) => id !== exam.id),
    createdExams: [exam, ...session.createdExams],
    notice,
  });
}

export function clearNotice(): void {
  updateSession({ notice: null });
}
