import { planMessage } from '../../(focus)/prototype/yeoul/message-timing';

export const TYPE_FROM = -0.6;
export const TYPE_UNTIL = -0.055;
export const PROMPT =
  '두 노선이 모두 지나는 후보지만 비교해 줘. 평균 도보 거리가 가장 짧은 곳을 추천하고 근거를 표로 정리해 줘.';

export const ANSWER = planMessage(
  '도서관 앞을 추천합니다. 203번이 지나지 않는 시장 앞을 제외하면, 평균 도보 거리가 210m로 시청 앞보다 70m 짧습니다.',
);
export const FILES = ['노선.md', '후보지.md', '비교표.md'] as const;
export const SEND_AT = 0.08;
export const ANSWER_AT = SEND_AT + 0.18;
export const FILES_AT = ANSWER_AT + ANSWER.duration / 1000;
export const FILE_FADE = 0.2;
export const ORCA_DONE = FILES_AT + FILE_FADE * FILES.length;

export function fileWindow(index: number): number[] {
  return [FILES_AT + FILE_FADE * index, FILES_AT + FILE_FADE * (index + 1)];
}
