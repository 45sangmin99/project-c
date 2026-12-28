// 창 이동과 구절을 드러내는 데 같은 가속 곡선을 사용한다. 시간 단위는 초다.
export const WINDOW_TIMING = {
  open: 0.44,
  minimize: 0.36,
  layout: 0.39,
  settle: 0.06,
} as const;
export const WINDOW_EASE = [0.24, 0, 0.26, 1] as const;
