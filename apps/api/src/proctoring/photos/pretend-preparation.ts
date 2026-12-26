import { randomUUID } from 'node:crypto';
import { deskItemSchema, photoKindSchema } from '@project-c/contracts';
import {
  type Database,
  proctoringPhotos,
  proctoringSessions,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';

/**
 * 테스트에서 휴대폰만 빼고 기업 시험의 준비를 모두 마친 것처럼 만든다. 올리고 확인하는 과정은
 * photos.db.spec.ts와 photo-checker.db.spec.ts에서 본다. 휴대폰을 연결하면 배치를 다시 해야 하므로 연결한 다음에 부른다.
 */
export async function pretendPreparation(
  db: Database,
  sessionId: string,
): Promise<void> {
  await db
    .update(proctoringSessions)
    .set({ clearedItems: [...deskItemSchema.options] })
    .where(eq(proctoringSessions.id, sessionId));
  await db.insert(proctoringPhotos).values(
    photoKindSchema.options.map((kind) => ({
      id: randomUUID(),
      sessionId,
      kind,
      mimeType: kind === 'surroundings' ? 'video/webm' : 'image/jpeg',
      byteSize: 1,
      uploadedAt: sql`now()`,
      foundObjects: [],
      acceptedAt: sql`now()`,
    })),
  );
}
