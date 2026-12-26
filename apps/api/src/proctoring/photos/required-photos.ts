import { deskItemSchema, type PhotoKind } from '@project-c/contracts';
import { proctoringPhotos, proctoringSessions } from '@project-c/database';
import {
  and,
  arrayContains,
  eq,
  exists,
  isNotNull,
  type SQL,
} from 'drizzle-orm';
import type { Transaction } from '../session-state.js';
import { CHECKED_KINDS } from './photo-check.js';

/** 기업 시험을 시작하려면 있어야 하는 사진과 영상 */
const REQUIRED_KINDS: readonly PhotoKind[] = [
  'face',
  'id-card',
  'surroundings',
  'desk',
  'placement',
];

/**
 * 체크리스트를 모두 확인했고 필요한 사진이 있는지. 감독의 행을 잠근 다음, proctoring_sessions를 고치는 쿼리의 조건으로 쓴다.
 * 책상과 배치 사진은 응시자가 결과를 확인하고 넘어간 것이어야 한다. 모델이 무엇을 찾았는지는 보지 않는다.
 */
export function hasRequiredPhotos(tx: Transaction): SQL | undefined {
  return and(
    arrayContains(proctoringSessions.clearedItems, [...deskItemSchema.options]),
    ...REQUIRED_KINDS.map((kind) =>
      exists(
        tx
          .select({ id: proctoringPhotos.id })
          .from(proctoringPhotos)
          .where(
            and(
              eq(proctoringPhotos.sessionId, proctoringSessions.id),
              eq(proctoringPhotos.kind, kind),
              isNotNull(proctoringPhotos.uploadedAt),
              CHECKED_KINDS.some((checked) => checked === kind)
                ? isNotNull(proctoringPhotos.acceptedAt)
                : undefined,
            ),
          ),
      ),
    ),
  );
}
