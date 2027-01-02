// 랜딩에서만 쓰는 연출용 증감치다. 실제 평가 점수는 바꾸지 않는다.
const delta = { '!!': 25, '!': 2, '!?': 0, '✓': 1, '?!': -1, '??': -20 };

export function landingScores(
  steps: readonly { mark: keyof typeof delta }[],
  score: number,
) {
  let total =
    Math.round(score) - steps.reduce((sum, s) => sum + delta[s.mark], 0);
  return steps.map(({ mark }) => {
    total += delta[mark];
    return { total, change: delta[mark] };
  });
}

// 각 강조 지점에서 감속하고, 숫자가 다 바뀐 뒤에도 문장을 읽을 시간을 둔다.
const scenes = [
  { turn: 1, time: 0 },
  { turn: 1, time: 650 },
  { turn: 6, time: 3100 },
  { turn: 6, time: 5650 },
  { turn: 13, time: 9150 },
  { turn: 13, time: 11900 },
  { turn: 16, time: 13500 },
];

export function replayPosition(ms: number) {
  for (let i = 1; i < scenes.length; i++) {
    const next = scenes[i];
    if (ms >= next.time) continue;
    const prev = scenes[i - 1];
    const t = (ms - prev.time) / (next.time - prev.time);
    // 양 끝에서만 속도를 낮춰 중간 프롬프트도 충분히 보이게 한다.
    const eased =
      t < 0.1 ? 5 * t * t : t > 0.9 ? 0.9 - 5 * (1 - t) ** 2 : t - 0.05;
    return prev.turn + (next.turn - prev.turn) * (eased / 0.9);
  }
  return 16;
}

export function activeTurn(position: number) {
  // 긴 프롬프트가 기준선에 도달하기 전에 강조가 시작되지 않도록 한다.
  const next = Math.ceil(position);
  return next === 6 || next === 13
    ? Math.floor(position)
    : Math.floor(position + 0.17);
}
