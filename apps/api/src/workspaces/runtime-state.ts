import { isIPv4 } from 'node:net';
import { z } from 'zod';
function isPrivate(value: string): boolean {
  return (
    isIPv4(value) &&
    /^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/.test(value)
  );
}
export const route = z.object({
  ip: z.string().refine(isPrivate),
  taskId: z.string(),
  generation: z.int(),
});
export type Route = z.infer<typeof route>;
export type RuntimeState =
  | { state: 'pending'; stage: 'placing' | 'downloading' }
  | { state: 'collector-stopped' }
  | { state: 'stopped'; confirmedLimit?: boolean }
  | { state: 'ready'; route: Route };
