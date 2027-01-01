import 'server-only';
import {
  workspaceProblem,
  workspaceStatus,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { fetchApi } from './api';

/** 체험 링크는 공개 목록, 회원의 최신 응시, 예시 기록으로 대체하지 않는다. */
export async function requireTrial(
  problemId: string,
  trial: unknown,
): Promise<WorkspaceStatus> {
  const id = z.uuid().safeParse(trial);
  if (!id.success || !workspaceProblem.safeParse(problemId).success) notFound();
  const response = await fetchApi('/v1/attempts/trial/' + id.data);
  if (!response.ok) notFound();
  const attempt = workspaceStatus.parse(await response.json());
  if (
    !attempt.trial ||
    attempt.problemId !== problemId ||
    attempt.attemptId !== id.data
  )
    notFound();
  return attempt;
}
