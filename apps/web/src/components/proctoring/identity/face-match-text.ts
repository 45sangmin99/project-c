import type { FaceMatch, ProctoringPhotos } from '@project-c/contracts';
import { MIN_SAME_PERSON_SIMILARITY } from '../vision/face-recognizer';

/** 휴대폰이 비교하는 동안에는 undefined, 비교하지 못했으면 null이다. */
export type FaceMatchState = FaceMatch | null | undefined;

/** 신분증을 올리기 전에 응시자에게 알린다. 결과로 막지 않으므로 다시 찍기를 권하기만 한다. */
export function describeMatchToApplicant(match: FaceMatchState): string {
  if (match === undefined) {
    return '이 휴대폰에서 신분증의 사진과 시작 전 얼굴 사진을 비교하고 있습니다.';
  }
  if (match === null) {
    return '얼굴 사진과 자동으로 비교하지 못했습니다. 그대로 올리면 담당자가 직접 비교합니다.';
  }
  if (match.similarity === null) {
    return '얼굴을 찾지 못했습니다. 신분증의 사진이 흐리거나 빛이 비치면 다시 찍어 주세요. 잘 보이면 그대로 올려도 됩니다. 담당자가 직접 비교합니다.';
  }
  return match.similarity >= MIN_SAME_PERSON_SIMILARITY
    ? '신분증의 사진과 시작 전 얼굴 사진이 비슷합니다.'
    : '신분증의 사진과 시작 전 얼굴 사진이 다르게 보입니다. 신분증의 사진이 흐리거나 빛이 비치면 다시 찍어 주세요. 자동 비교는 틀릴 수 있으니 잘 보이면 그대로 올려도 됩니다. 담당자가 직접 비교합니다.';
}

/** 담당자에게 알린다. 사진을 폐기한 뒤에도 남는다. */
export function describeMatchToReviewer({
  photos,
}: Pick<ProctoringPhotos, 'photos'>): string {
  const idCard = photos.find(({ kind }) => kind === 'id-card');
  const face = photos.find(({ kind }) => kind === 'face');
  if (!idCard || !face) {
    return '자동 비교: 신분증이나 얼굴 사진이 없어 비교하지 않았습니다.';
  }
  const { faceMatch } = idCard;
  if (faceMatch === null) {
    return '자동 비교: 지원자의 휴대폰이 비교하지 못했습니다.';
  }
  if (faceMatch.facePhotoId !== face.id) {
    return '자동 비교: 비교한 다음 얼굴 사진을 다시 찍어, 지금 사진과 비교한 결과가 없습니다.';
  }
  if (faceMatch.similarity === null) {
    return '자동 비교: 신분증이나 얼굴 사진에서 얼굴을 찾지 못했습니다.';
  }
  const result =
    faceMatch.similarity >= MIN_SAME_PERSON_SIMILARITY
      ? '비슷함'
      : '다르게 보임';
  return `자동 비교: ${result} (유사도 ${faceMatch.similarity.toFixed(2)}, 기준 ${MIN_SAME_PERSON_SIMILARITY.toFixed(2)})`;
}
