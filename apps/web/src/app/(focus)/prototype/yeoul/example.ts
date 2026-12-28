import { evaluate } from './evaluate';
import { FIRST_PROMPT, type Turn } from './task';

export const DATE = '7월 8일 오전 2시부터 4시까지';
export const BEFORE =
  '정기 점검을 진행할 예정입니다. 점검 시간 동안에는 일부 서비스 이용이 제한될 수 있으니 참고해 주세요.';
export const AFTER = '정기 점검으로 일부 서비스 이용이 제한됩니다.';
export const REVISION = '시간은 그대로 두고, 한 문장으로 짧게 줄여 줘.';
export const SAMPLE_DRAFT = DATE + ' ' + AFTER;
export const EXAMPLE_TURNS: readonly Turn[] = [
  {
    question: FIRST_PROMPT,
    files: ['schedule'],
    answer: DATE + ' ' + BEFORE,
    mode: 'demo',
  },
  { question: REVISION, files: [], answer: SAMPLE_DRAFT, mode: 'demo' },
];
export const SAMPLE_SCORE = evaluate({
  draft: SAMPLE_DRAFT,
  turns: EXAMPLE_TURNS,
  opened: ['schedule'],
}).reduce((total, finding) => total + finding.score, 0);

export const STEPS = [
  { at: 0, reviewAt: 4.5, app: 'slack', title: '업무 요청 확인' },
  { at: 6, reviewAt: 10.5, app: 'files', title: '자료 확인' },
  { at: 12, reviewAt: 18.5, app: 'orca', title: '첫 질문 보내기' },
  { at: 20, reviewAt: 25.5, app: 'orca', title: '초안 다듬기' },
  { at: 27, reviewAt: 29.5, app: 'vsc', title: '공지문 수정' },
  { at: 33, reviewAt: 33, app: 'vsc', title: '제출 결과' },
] as const;
export const RESULT_AT = STEPS[5].at;

export const OVERVIEW_AT = RESULT_AT - 0.8;

export interface ExampleFrame {
  readonly time: number;
  readonly step: (typeof STEPS)[number];
  readonly result: boolean;
}

export function exampleFrame(seconds: number): ExampleFrame {
  const time = Math.max(0, Math.min(seconds, RESULT_AT));
  return {
    time,
    step: STEPS.findLast((item) => time >= item.at) ?? STEPS[0],
    result: time === RESULT_AT,
  };
}

export function seekStep({
  time,
  direction,
  paused,
}: {
  readonly time: number;
  readonly direction: -1 | 1;
  readonly paused: boolean;
}): number {
  const index = STEPS.indexOf(exampleFrame(time).step) + direction;
  const target = STEPS[index];
  if (!target) {
    return time;
  }
  return paused ? target.reviewAt : target.at;
}

export function rewindDuration(from: number, reduced: boolean): number {
  if (reduced) {
    return 0;
  }
  return Math.min(1.15, from / 8);
}
