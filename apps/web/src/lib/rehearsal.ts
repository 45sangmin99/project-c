/** 감독 연습에서 작업 공간을 만들지 않고 시연 화면을 여는 문제 */
const REHEARSAL_PROBLEM_ID = 'musinsa';

export function hasRehearsal(problemId: string): boolean {
  return problemId === REHEARSAL_PROBLEM_ID;
}

/** 감독은 풀이 주소에서만 이어지므로 시연 화면도 풀이 주소에서 연다. */
export function createRehearsalHref(problemId: string): string {
  return `/problems/${problemId}/solve?rehearsal=on`;
}

/** 풀이 주소로 들어왔을 때 작업 공간 대신 시연 화면을 열지 */
export function shouldRehearse(
  problemId: string,
  rehearsal: string | string[] | undefined,
): boolean {
  return rehearsal === 'on' && hasRehearsal(problemId);
}
