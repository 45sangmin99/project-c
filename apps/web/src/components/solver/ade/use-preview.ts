import type { WorkspaceInput } from '@project-c/contracts';
import { useCallback, useMemo, useState } from 'react';
import { z } from 'zod';
import { useRequests } from './use-requests';

const portsSchema = z.object({
  type: z.enum(['session.state', 'preview.ports']),
  ports: z.array(z.number()),
});
const pageSchema = z.object({
  status: z.number(),
  statusText: z.string(),
  /** 답이 스스로 밝힌 형식 */
  type: z.string(),
  /** 다른 주소로 보내는 답이면 그 주소 */
  location: z.string().optional(),
  text: z.string(),
  isBinary: z.boolean(),
  isCut: z.boolean(),
  size: z.number(),
  ms: z.number(),
});
export type PreviewPage = z.infer<typeof pageSchema>;
const urlSchema = z.object({ url: z.string().nullable() });
const commandSchema = z.object({ command: z.string().nullable() });

const TIMEOUT_MS = 20_000;
const fail = (code?: string) =>
  new Error(
    code === 'PORT' || code === 'ECONNREFUSED'
      ? '서버가 꺼져 있습니다.'
      : code === 'ABORT_ERR' || code === undefined
        ? '서버가 답하지 않습니다.'
        : '응답을 읽지 못했습니다.',
  );

export interface Preview {
  /** 응시자나 AI가 켜 둔 서버의 포트 */
  readonly ports: readonly number[];
  /** 주소의 응답을 읽는다. */
  readonly read: (port: number, path: string) => Promise<PreviewPage>;
  /** 웹 화면을 볼 주소. 미리보기 도메인이 없는 서버면 null이다. */
  readonly open: (port: number) => Promise<string | null>;
  /** 이 워크트리의 서버를 켜는 명령. 모르면 null이다. */
  readonly command: (tree: string) => Promise<string | null>;
}

export function usePreview(
  send: (message: WorkspaceInput) => boolean,
  isConnected: boolean,
): Preview & { readonly receive: (packet: unknown) => void } {
  const [ports, setPorts] = useState<readonly number[]>([]);
  const { ask, receive: receiveResult } = useRequests({
    send,
    isConnected,
    type: 'preview.result',
    timeout: TIMEOUT_MS,
    fail,
  });
  const receive = useCallback(
    (packet: unknown) => {
      const { data } = portsSchema.safeParse(packet);
      if (data) {
        setPorts((current) =>
          current.join() === data.ports.join() ? current : data.ports,
        );
      }
      receiveResult(packet);
    },
    [receiveResult],
  );
  return useMemo(
    () => ({
      ports,
      receive,
      read: (port, path) =>
        ask({ type: 'preview.fetch', data: { port, path } }, pageSchema),
      open: async (port) =>
        (await ask({ type: 'preview.open', data: { port } }, urlSchema)).url,
      command: async (tree) =>
        (await ask({ type: 'preview.command', data: { tree } }, commandSchema))
          .command,
    }),
    [ports, receive, ask],
  );
}
