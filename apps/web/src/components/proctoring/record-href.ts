// 서버 컴포넌트에서도 값을 쓰므로 클라이언트 모듈과 나눠 둔다.

/** 감독 기록에서 처음 보여 줄 장면의 이름을 담는 주소의 값 */
const SCENE_PARAM = 'scene';

/** 지원자의 감독 기록 화면. sceneKey를 넣으면 그 장면부터 보여 준다. */
export function createRecordHref(
  examId: string,
  applicantId: string,
  sceneKey?: string,
): string {
  const query =
    sceneKey === undefined
      ? ''
      : `?${new URLSearchParams({ [SCENE_PARAM]: sceneKey })}`;
  return `/company/exams/${encodeURIComponent(examId)}/applicants/${encodeURIComponent(applicantId)}/proctoring${query}`;
}

export function readSceneKey(search: string): string | null {
  return new URLSearchParams(search).get(SCENE_PARAM);
}
