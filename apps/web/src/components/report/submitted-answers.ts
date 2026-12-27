import {
  readPracticeRecord,
  savePracticeRecord,
} from '../solver/practice-record';

function storageKey(problemId: string) {
  return 'practice-answers:' + problemId;
}

export type AnswerTarget = {
  readonly problemId: string;
  readonly owner: string | null;
  readonly submittedAt: number | null;
};

export async function getAnswerTarget(
  problemId: string,
  isSample: boolean,
): Promise<AnswerTarget | null> {
  const { owner, record } = await readPracticeRecord(problemId, { isSample });
  if (!owner && isSample) {
    return { problemId, owner, submittedAt: null };
  }
  if (!record || record.answers !== null) {
    return null;
  }
  return { problemId, owner, submittedAt: record.submittedAt };
}

export async function saveAnswers(
  target: AnswerTarget,
  answers: readonly string[],
): Promise<boolean> {
  const { problemId, owner, submittedAt } = target;
  const demo = owner === null && submittedAt === null;
  const { record } = await readPracticeRecord(problemId, {
    expectedOwner: owner,
    isSample: demo,
  });
  if (demo) {
    const key = storageKey(problemId);
    sessionStorage.removeItem(key);
    sessionStorage.setItem(key, JSON.stringify(answers));
    return true;
  }
  if (
    !record ||
    record.submittedAt !== submittedAt ||
    record.answers !== null
  ) {
    return false;
  }
  return savePracticeRecord(owner, problemId, {
    ...record,
    answers: [...answers],
  });
}

export async function readAnswers(
  problemId: string,
): Promise<readonly string[] | null> {
  const { record, owner } = await readPracticeRecord(problemId, {
    isSample: true,
  });
  if (owner) {
    return record?.answers ?? null;
  }
  const raw = sessionStorage.getItem(storageKey(problemId));
  const value: unknown = raw && JSON.parse(raw);
  return Array.isArray(value) &&
    value.every((entry) => typeof entry === 'string')
    ? value
    : null;
}
