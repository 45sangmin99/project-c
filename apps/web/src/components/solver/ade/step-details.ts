import { useEffect, useSyncExternalStore } from 'react';
import { z } from 'zod';
import { useWork } from './ade-context';

const detailSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string() }),
  z.object({
    kind: z.literal('change'),
    path: z.string(),
    before: z.string().nullable(),
    after: z.string().nullable(),
  }),
]);
type StepDetail = z.infer<typeof detailSchema>;
const packetSchema = z.object({
  type: z.literal('step.detail'),
  callId: z.string(),
  detail: detailSchema.nullable(),
});

// 펼친 단계의 내용. 한 번 끝난 단계는 바뀌지 않으므로 다시 묻지 않는다.
const details = new Map<string, StepDetail | null>();
const listeners = new Set<() => void>();
const watch = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function clearStepDetails(): void {
  details.clear();
}

export function receiveStepDetail(packet: unknown): void {
  const parsed = packetSchema.safeParse(packet);
  if (parsed.success) {
    details.set(parsed.data.callId, parsed.data.detail);
    for (const listener of listeners) {
      listener();
    }
  }
}

/** 단계의 내용을 서버에 묻는다. 기다리는 동안은 undefined, 서버에 없으면 null이다. */
export function useStepDetails(
  session: string,
  callId: string,
): StepDetail | null | undefined {
  const { send } = useWork();
  const detail = useSyncExternalStore(
    watch,
    () => details.get(callId),
    () => undefined,
  );
  useEffect(() => {
    if (!details.has(callId)) {
      send({
        type: 'step.read',
        requestId: crypto.randomUUID(),
        data: { session, callId },
      });
    }
  }, [send, session, callId]);
  return detail;
}
