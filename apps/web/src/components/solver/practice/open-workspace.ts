import {
  WORKSPACE_LOGIN_MS,
  workspaceStatus,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { api } from './api';

/** 풀이 화면에서 응시를 읽는다. 준비 화면에서 미리 만든 환경이면 이때부터 로그인 시간을 재게 한다. */
export async function openWorkspace(
  id: string,
  signal?: AbortSignal,
  prepared = false,
): Promise<WorkspaceStatus> {
  const path = '/' + id;
  // 안내에서 확인한 응시는 서버가 소유자와 보류 상태를 다시 검사하고 최신 상태를 돌려준다.
  if (prepared)
    return api(path + '/enter', workspaceStatus, {}, undefined, signal);
  const result = await api(path, workspaceStatus, undefined, undefined, signal);
  return isHeld(result)
    ? api(path + '/enter', workspaceStatus, {}, undefined, signal)
    : result;
}

function isHeld({ state, prepareUntil, serverTime }: WorkspaceStatus): boolean {
  return (
    (state === 'QUEUED' || state === 'PREPARING' || state === 'READY') &&
    prepareUntil !== null &&
    (state === 'QUEUED' ||
      Date.parse(prepareUntil) - Date.parse(serverTime) > WORKSPACE_LOGIN_MS)
  );
}
