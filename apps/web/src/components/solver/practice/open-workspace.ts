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
): Promise<WorkspaceStatus> {
  const path = '/' + id;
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
