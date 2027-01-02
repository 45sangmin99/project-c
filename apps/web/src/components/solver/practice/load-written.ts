import { writtenResult, type WrittenResult } from '@project-c/contracts';
import { api } from './api';

// 제출 화면에서만 출제한다. 홈의 완료 여부 조회나 복기 열람은 모델을 호출하지 않는다.
const preparing = new Map<string, Promise<WrittenResult>>();
export async function loadWritten(path: string, signal: AbortSignal) {
  const data = await api(path, writtenResult, undefined, undefined, signal);
  signal.throwIfAborted();
  if (data.state !== 'written' || !data.officeEnabled || data.officeToken)
    return data;
  const pending = preparing.get(path);
  if (pending) return pending;
  // 화면이 다시 마운트돼도 이미 시작한 출제 요청을 공유한다.
  const request = api(path, writtenResult, { officePrepare: true }).finally(
    () => preparing.delete(path),
  );
  preparing.set(path, request);
  return request;
}
