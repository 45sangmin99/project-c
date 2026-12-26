import type { PhotoKind } from '@project-c/contracts';
import {
  type Database,
  proctoringPhotos,
  proctoringSessions,
} from '@project-c/database';
import { and, eq, exists, isNotNull, type SQL } from 'drizzle-orm';

/** 기업 시험을 시작하려면 있어야 하는 사진 */
const REQUIRED_KINDS: readonly PhotoKind[] = ['face', 'id-card'];

/** proctoring_sessions를 읽거나 고치는 쿼리의 조건으로 쓴다. */
export function hasRequiredPhotos(db: Database): SQL | undefined {
  return and(
    ...REQUIRED_KINDS.map((kind) =>
      exists(
        db
          .select({ id: proctoringPhotos.id })
          .from(proctoringPhotos)
          .where(
            and(
              eq(proctoringPhotos.sessionId, proctoringSessions.id),
              eq(proctoringPhotos.kind, kind),
              isNotNull(proctoringPhotos.uploadedAt),
            ),
          ),
      ),
    ),
  );
}
