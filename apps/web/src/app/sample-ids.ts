// packages/database/src/sample-company.ts가 넣는 예시 시험과 지원자의 ID를 예시 채점 결과의 열쇠로 바꾼다.
// 채점 결과 API가 생기면 이 파일을 지운다.

const PREFIX = '00000000-0000-4000-8000-';
const FIRST_APPLICANT = 0x100;

/** 시험은 '1', 지원자는 'a'처럼 짧은 이름. 예시가 아니면 받은 ID를 그대로 돌려준다. */
export function toSampleKey(id: string): string {
  if (!id.startsWith(PREFIX)) {
    return id;
  }
  const number = Number.parseInt(id.slice(PREFIX.length), 16);
  return number > FIRST_APPLICANT
    ? String.fromCharCode(96 + number - FIRST_APPLICANT)
    : String(number);
}
