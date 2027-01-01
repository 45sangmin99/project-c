import 'server-only';
import {
  type AuthoredProblemRecord,
  authoredProblemSchema,
  authoredProblemsSchema,
} from '@project-c/contracts';
import type { AuthoredProblem } from '@/components/author/authored-problem';
import { findChecks } from '@/components/author/content-checks';
import { formatKoreanDay, formatKoreanTime } from '../korean-time';
import { fetchApi } from './api';

// requireLogin으로 로그인을 확인한 다음 부른다.

export async function findMyProblems(): Promise<readonly AuthoredProblem[]> {
  const response = await fetchApi('/authored-problems');
  if (!response.ok) {
    throw new Error(`출제한 문제를 불러오지 못했습니다: ${response.status}`);
  }
  return authoredProblemsSchema
    .parse(await response.json())
    .problems.map(toAuthoredProblem);
}

/** 없거나 다른 사람의 문제면 null이다. */
export async function findMyProblem(
  problemId: string,
): Promise<AuthoredProblem | null> {
  const response = await fetchApi(
    `/authored-problems/${encodeURIComponent(problemId)}`,
  );
  if (response.status === 404 || response.status === 400) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`출제한 문제를 불러오지 못했습니다: ${response.status}`);
  }
  return toAuthoredProblem(authoredProblemSchema.parse(await response.json()));
}

function toAuthoredProblem(record: AuthoredProblemRecord): AuthoredProblem {
  const { id, content } = record;
  const base = { id, content, checks: findChecks(content) };
  switch (record.state) {
    case 'draft':
      return {
        ...base,
        state: 'draft',
        savedAt: formatKoreanTime(record.savedAt),
      };
    case 'waiting':
      return {
        ...base,
        state: 'waiting',
        requestedAt: formatKoreanDay(record.requestedAt),
      };
    case 'returned':
      return {
        ...base,
        state: 'returned',
        returnedAt: formatKoreanDay(record.returnedAt),
        hasEdits: record.hasEdits,
        notes: record.notes,
      };
    case 'approved':
      return {
        ...base,
        state: 'approved',
        approvedAt: formatKoreanDay(record.approvedAt),
      };
    default:
      throw new Error(`처리하지 않은 상태: ${record satisfies never}`);
  }
}
