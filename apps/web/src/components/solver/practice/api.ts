import { workspaceError, workspaceStatus } from '@project-c/contracts';
import { z } from 'zod';

export const latestSchema = z.object({ attempt: workspaceStatus.nullable() });
export class PracticeFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryId?: string,
  ) {
    super(message);
  }
}
export function attemptPath(id: string, isTrial = false): string {
  return (isTrial ? '/trial/' : '/') + id;
}

export class TrialAccessDenied extends PracticeFailure {}

export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
  key?: string,
  signal?: AbortSignal,
): Promise<T> {
  const isTrial = path === '/trial' || path.startsWith('/trial/');
  const response = await fetch('/api/v1/attempts' + path, {
    method: body === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    signal,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(key ? { 'Idempotency-Key': key } : {}),
      ...(isTrial && body !== undefined ? { 'X-Sphinx-Trial': '1' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const value = workspaceError.safeParse(result);
    if (isTrial && [401, 403, 404, 410].includes(response.status)) {
      throw new TrialAccessDenied(
        value.data?.code ?? 'DENIED',
        value.data?.message ?? '이 브라우저에서 체험 기록을 열 수 없어요.',
      );
    }
    if (value.success)
      throw new PracticeFailure(
        value.data.code,
        value.data.message,
        value.data.retryId,
      );
    throw new PracticeFailure(
      'CONNECTION',
      '응시 서버에 연결할 수 없습니다. 다시 시도해 주세요.',
    );
  }
  return schema.parse(result);
}
export function describe(error: unknown): string {
  return error instanceof PracticeFailure
    ? error.message
    : '연결이 불안정합니다. 잠시 후 다시 시도해 주세요.';
}
export function formatBytes(bytes: number): string {
  return bytes >= 1048576
    ? (bytes / 1048576).toFixed(1) + ' MB'
    : bytes >= 1024
      ? (bytes / 1024).toFixed(1) + ' KB'
      : bytes + ' B';
}
export function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = seconds % 60;
  return [
    h ? String(h) : null,
    String(m).padStart(2, '0'),
    String(s).padStart(2, '0'),
  ]
    .filter(Boolean)
    .join(':');
}
