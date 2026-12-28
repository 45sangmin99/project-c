import { z } from 'zod';

export const providerSchema = z.enum(['codex', 'claude', 'antigravity']);
export type DesktopProvider = z.infer<typeof providerSchema>;
export const labels = {
  codex: 'Codex',
  claude: 'Claude Code',
  antigravity: 'Google Antigravity',
};
export const remoteSchema = z.object({
  id: z.uuidv4(),
  revision: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
});
export type Remote = z.infer<typeof remoteSchema>;
export const desktopSchema = z.object({
  owner: z.uuid().nullable(),
  providers: z.array(providerSchema),
});
export type DesktopAccess = z.infer<typeof desktopSchema>;

const file = z.strictObject({
  name: z.string().min(1).max(400),
  text: z.string(),
});
export const snapshotSchema = z.strictObject({ files: z.array(file).max(300) });
const attempt = { problem: z.uuidv4() };
export const desktopRequest = z.intersection(
  z.object({ owner: z.uuid() }),
  z.discriminatedUnion('action', [
    z
      .object({
        action: z.literal('terminal'),
        provider: providerSchema,
        mode: z.enum(['chat', 'login', 'logout']),
        problem: z.union([z.literal('account'), z.uuidv4()]),
      })
      .refine((v) => (v.mode === 'chat') === (v.problem !== 'account')),
    z.object({
      action: z.literal('seed'),
      ...attempt,
      files: z
        .array(file.extend({ editable: z.boolean() }))
        .min(1)
        .max(300),
    }),
    z.object({ action: z.literal('read'), ...attempt }),
    z.object({ action: z.literal('finish'), ...attempt }),
  ]),
);
export type DesktopRequest = z.infer<typeof desktopRequest>;
export const terminalSchema = z.object({
  url: z.url({ protocol: /^wss$/ }),
  ticket: z.string().min(1),
});
