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

/**
 * 새 풀이 화면(ADE)을 열지. ADE_STUDIO를 지우고 웹을 다시 켜면 모두 기존 화면으로 돌아간다.
 * - choice: 주소에 studio=ade를 붙인 사람만 새 화면으로 연다.
 * - all: 모두 새 화면으로 연다. studio=classic을 붙이면 기존 화면이다.
 */
export function opensAde(choice: string | string[] | undefined): boolean {
  switch (process.env.ADE_STUDIO) {
    case 'all':
      return choice !== 'classic';
    case 'choice':
      return choice === 'ade';
    default:
      return false;
  }
}
