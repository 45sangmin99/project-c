/** 감독의 폴더 아래에 둬서 감독을 지울 때 함께 지워지게 한다. */
export function getPhotoKey(sessionId: string, photoId: string): string {
  return `proctoring/${sessionId}/photos/${photoId}`;
}
