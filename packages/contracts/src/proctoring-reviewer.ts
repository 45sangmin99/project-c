import { z } from 'zod';

export const loginReviewerSchema = z.object({
  password: z.string().min(1).max(200),
});
export type LoginReviewer = z.infer<typeof loginReviewerSchema>;
