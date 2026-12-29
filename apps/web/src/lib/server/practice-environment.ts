import 'server-only';
import { connection } from 'next/server';
import type { PublicSummary } from '@project-c/contracts';

/** 문제별로 명시적으로 켠 개인 연습에만 사용한다. 설정과 자료 위치는 브라우저에 넘기지 않는다. */
export async function usesWorkspace(
  id: string,
  publication?: Pick<PublicSummary, 'workspace'>,
): Promise<boolean> {
  await connection();
  if (process.env.WORKSPACES_ENABLED !== 'true') return false;
  if (publication) return publication.workspace;
  const catalog: unknown = JSON.parse(process.env.WORKSPACE_PROBLEMS ?? '{}');
  return !!catalog && typeof catalog === 'object' && Object.hasOwn(catalog, id);
}
