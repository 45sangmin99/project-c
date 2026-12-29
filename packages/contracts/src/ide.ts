import { z } from 'zod';
const file = z.strictObject({
  name: z.string().min(1).max(240),
  text: z.string().max(48000),
});
export const ideInput = z.strictObject({
  question: z.string().trim().min(1).max(16000),
  history: z
    .array(
      z.strictObject({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(3000),
      }),
    )
    .max(10),
  files: z.array(file.extend({ editable: z.boolean() })).max(80),
});
export const ideOutput = z.strictObject({
  reply: z.string().min(1).max(16000),
  edits: z.array(file).max(12),
});
