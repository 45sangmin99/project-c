import type { WorkspaceInput } from '@project-c/contracts';
import { useCallback, useEffect, useRef } from 'react';
import { z } from 'zod';

const resultSchema = z.object({
  type: z.string(),
  requestId: z.string(),
  ok: z.boolean(),
  code: z.string().optional(),
  data: z.unknown(),
});
type Result = z.infer<typeof resultSchema>;

type Requested = Extract<WorkspaceInput, { requestId: string }>;
/** 요청 번호는 여기에서 붙이므로 종류와 내용만 받는다. */
type Question<T = Requested> = T extends { type: infer Type; data: infer Data }
  ? { readonly type: Type; readonly data: Data }
  : never;

export type Ask = <T>(input: Question, schema: z.ZodType<T>) => Promise<T>;

interface RequestsOptions {
  readonly send: (message: WorkspaceInput) => boolean;
  readonly isConnected: boolean;
  /** 기다리는 답의 종류 */
  readonly type: 'git.result' | 'preview.result';
  readonly timeout: number;
  /** 실패를 알리는 오류를 만든다. 답이 오지 않았으면 code가 없다. */
  readonly fail: (code?: string) => Error;
}

/** 번호를 붙여 묻고 같은 번호의 답을 기다린다. */
export function useRequests({
  send,
  isConnected,
  type,
  timeout,
  fail,
}: RequestsOptions): {
  readonly ask: Ask;
  readonly receive: (packet: unknown) => void;
} {
  const waiting = useRef(new Map<string, (result: Result | null) => void>());
  const receive = useCallback(
    (packet: unknown) => {
      const { data } = resultSchema.safeParse(packet);
      if (data?.type === type) {
        waiting.current.get(data.requestId)?.(data);
      }
    },
    [type],
  );
  // 끊긴 동안의 답은 오지 않는다. 기다리던 것을 끝내 버튼이 멈춰 있지 않게 한다.
  useEffect(() => {
    if (!isConnected) {
      for (const finish of waiting.current.values()) {
        finish(null);
      }
    }
  }, [isConnected]);
  const ask: Ask = useCallback(
    (input, schema) =>
      new Promise((resolve, reject) => {
        const requestId = crypto.randomUUID();
        const finish = (result: Result | null) => {
          clearTimeout(timer);
          waiting.current.delete(requestId);
          const parsed = schema.safeParse(result?.data);
          if (result?.ok && parsed.success) {
            resolve(parsed.data);
          } else {
            reject(fail(result?.code));
          }
        };
        const timer = setTimeout(() => finish(null), timeout);
        waiting.current.set(requestId, finish);
        if (!send({ ...input, requestId })) {
          finish(null);
        }
      }),
    [send, timeout, fail],
  );
  return { ask, receive };
}
