import { describe, expect, it } from 'vitest';
import { JUMP, SIT, TUCK } from './cat-poses';
import {
  ANSWER,
  ANSWER_AT,
  FILES,
  ORCA_DONE,
  SEND_AT,
  TYPE_FROM,
  TYPE_UNTIL,
  fileWindow,
} from './orca-timing';
import {
  ANTICIPATION,
  MONITOR_HANDOFF,
  poseFrame,
  CURL_DURATION,
  HANDOFF,
  flightTransform,
  heightAt,
  keepPortrait,
  planFlight,
  sceneAt,
  type Stage,
} from './journey';

const STAGES: Stage[] = [
  {
    top: 91,
    width: 390,
    height: 844,
    anchors: [
      { scene: 'webcam', x: 195, y: 349, width: 333 },
      { scene: 'slack', x: 59, y: 1156, width: 40 },
      { scene: 'orca', x: 314, y: 1840, width: 40 },
      { scene: 'chart', x: 119, y: 2551, width: 168 },
    ],
  },
  {
    top: 71,
    width: 1280,
    height: 800,
    anchors: [
      { scene: 'webcam', x: 640, y: 268, width: 504 },
      { scene: 'slack', x: 101, y: 1078, width: 48 },
      { scene: 'orca', x: 1158, y: 1700, width: 40 },
      { scene: 'chart', x: 225, y: 2395, width: 295 },
    ],
  },
];

describe.each(STAGES)('고양이 착지 ($width × $height)', (stage) => {
  const { anchors, height } = stage;
  it('한 번에 여러 장면을 지나면 중간 지점을 방문하지 않는다', () => {
    expect(sceneAt(stage, anchors[3].y - height / 2, 0)).toBe(3);
    expect(sceneAt(stage, anchors[1].y - height / 2, 3)).toBe(1);
    expect(sceneAt(stage, 0, 3)).toBe(0);
  });
  it('장면 경계에서 방향을 살짝 바꿔도 재진입하지 않는다', () => {
    let scene = 0;
    for (let y = 0; y < anchors[3].y - height / 2; y += 5) {
      const next = sceneAt(stage, y, scene);
      if (next !== scene) {
        expect(next).toBe(scene + 1);
        expect(sceneAt(stage, y - 20, next)).toBe(next);
      }
      scene = next;
    }
    expect(scene).toBe(3);
  });
  it('짧은 화면에서 평가를 지나 버튼까지 내린 뒤 돌아오면 차트로 재진입한다', () => {
    const end = sceneAt(stage, anchors[3].y + 1, 3);
    expect(end).toBe(4);
    expect(sceneAt(stage, anchors[3].y - height * 0.4, end)).toBe(3);
  });
  it('아래로 스크롤하면 화면 위에서 출발해 같은 스크롤 위치에서 가속하고 착지한다', () => {
    const flight = planFlight(stage, 1, 'down', anchors[1].y - height * 0.65);
    expect(heightAt(flight, 0)).toBeLessThan(0);
    const middle = heightAt(flight, 0.5);
    expect(middle - heightAt(flight, 0)).toBeLessThan(
      heightAt(flight, 1) - middle,
    );
    expect(heightAt(flight, 1)).toBeCloseTo(flight.landingY);
  });
  it('위로 스크롤하면 화면 아래에서 올라와 정점을 지나 떨어진다', () => {
    const flight = planFlight(stage, 2, 'up', anchors[2].y - height * 0.36);
    expect(heightAt(flight, 0)).toBeGreaterThan(height + flight.size);
    expect(heightAt(flight, 0.7)).toBeLessThan(flight.landingY);
    expect(heightAt(flight, 1)).toBeCloseTo(flight.landingY);
  });
  it('비행 중 스크롤을 더 해도 착지 순간에 바뀐 웹캠 위치와 일치한다', () => {
    const flight = planFlight(stage, 0, 'up', 90);
    for (const scroll of [0, 30, 90]) {
      expect(flightTransform(flight, 0, scroll)).toContain(
        `translate(${anchors[0].x}px,${anchors[0].y - stage.top}px)`,
      );
    }
  });
});

describe.each(STAGES)(
  '장면 재진입과 전송 버튼 착지 ($width × $height)',
  (stage) => {
    const { anchors, height } = stage;
    it('지나간 프로필은 화면에서 사라지거나 되돌아올 때 다음 착지까지 비운다', () => {
      const edge = anchors[1].y - 20;
      expect(keepPortrait(stage, 'slack', edge, edge - 12)).toBe(true);
      expect(keepPortrait(stage, 'slack', edge, edge + 12)).toBe(false);
      expect(keepPortrait(stage, 'slack', edge + 60)).toBe(false);
      const bottom = anchors[2].y - height + 24;
      expect(keepPortrait(stage, 'orca', bottom, bottom + 12)).toBe(true);
      expect(keepPortrait(stage, 'orca', bottom, bottom - 12)).toBe(false);
      expect(keepPortrait(stage, 'orca', bottom - 64)).toBe(false);
    });
    it('Orca에 접근하는 마지막 구간까지 가로 속도를 유지한다', () => {
      const scroll = anchors[2].y - height * 0.7;
      const flight = planFlight(stage, 2, 'down', scroll);
      const pathX = (t: number) =>
        Number(
          flightTransform(flight, (t - 1) * flight.duration, scroll).match(
            /translate\(([-.\d]+)px/,
          )?.[1],
        );
      expect(pathX(1) - pathX(0.9)).toBeCloseTo(pathX(0.6) - pathX(0.5));
      expect(pathX(1) - pathX(0.9)).toBeGreaterThan(stage.width * 0.04);
    });
    it('Orca 착지와 모핑 중에는 스크롤을 움직여도 전송 버튼에 대한 상대 위치가 변하지 않는다', () => {
      const scroll = anchors[2].y - height * 0.7;
      const flight = planFlight(stage, 2, 'down', scroll);
      for (const time of [0, 0.05, CURL_DURATION / 2, ...HANDOFF]) {
        const start = flightTransform(flight, time, scroll);
        expect(flightTransform(flight, time, scroll + 70)).toBe(start);
        expect(flightTransform(flight, time, scroll - 70)).toBe(start);
      }
    });
  },
);

describe.each(STAGES)('Orca 전송과 응답 순서 ($width × $height)', (stage) => {
  it('위아래 두 방향에서 프롬프트 입력을 끝낸 다음 전송 버튼에 착지한다', () => {
    for (const direction of ['down', 'up'] as const) {
      const flight = planFlight(
        stage,
        2,
        direction,
        stage.anchors[2].y - stage.height / 2,
      );
      expect(-flight.duration).toBeLessThanOrEqual(TYPE_FROM);
      expect(TYPE_UNTIL).toBeLessThan(0);
      expect(SEND_AT).toBeGreaterThanOrEqual(0);
      expect(ANSWER_AT).toBeGreaterThan(SEND_AT);
    }
  });
  it('몸을 만 뒤 얼굴이 전송 버튼 중앙에 맞춰진다', () => {
    const target = stage.anchors[2];
    const scroll = target.y - stage.height / 2;
    const flight = planFlight(stage, 2, 'down', scroll);
    const portraitScale = target.width / 88;
    const feet = target.y - stage.top + 66 * portraitScale;
    const transform = flightTransform(flight, HANDOFF[0], scroll);
    expect(transform).toContain(`translate(${target.x}px,${feet}px)`);
    expect(transform).toContain(`scale(${portraitScale},${portraitScale})`);
  });
});

it('RAON 마지막 구절까지 표시한 후 파일을 위에서부터 하나씩 드러낸다', () => {
  let end = ANSWER_AT + ANSWER.duration / 1000;
  for (const index of FILES.keys()) {
    const [from, to] = fileWindow(index);
    expect(from).toBeGreaterThanOrEqual(end);
    expect(to).toBeGreaterThan(from);
    end = to;
  }
  expect(ORCA_DONE).toBe(end);
});

describe('참고 동작을 적용한 고양이 자세', () => {
  it('도약 전 뒷발로 지지하고 앞발이 먼저 떨어진다', () => {
    const crouch = JUMP.find((pose) => pose.frame === 10);
    const push = JUMP.find((pose) => pose.frame === 13);
    expect(crouch?.headY).toBeGreaterThan(JUMP[0].headY);
    expect(push?.hind).toMatch(/ 100$/);
    expect(push?.fore).not.toMatch(/ 100$/);
  });

  it('앞발이 바닥에 닿은 뒤 뒷발과 꼬리가 순서대로 내려온다', () => {
    const front = JUMP.find((pose) => pose.frame === 31);
    const rear = JUMP.find((pose) => pose.frame === 34);
    const crouch = JUMP.find((pose) => pose.frame === 36);
    expect(front?.fore).toMatch(/ 100$/);
    expect(front?.hind).not.toMatch(/ 100$/);
    expect(rear?.hind).toMatch(/ 100$/);
    for (const pose of [front, rear, crouch]) {
      expect(pose?.fore).toMatch(/L42 100$/);
    }
    expect(rear?.fore).not.toEqual(crouch?.fore);
    expect(rear?.tail).not.toEqual(crouch?.tail);
  });

  it('다리와 몸통, 꼬리는 모든 자세에서 보간 가능한 같은 SVG 경로 구조를 유지한다', () => {
    for (const key of [
      'tail',
      'body',
      'hind',
      'farHind',
      'fore',
      'farFore',
    ] as const) {
      const structure = (path: string) => path.replace(/-?\d+(?:\.\d+)?/g, '#');
      for (const pose of [...JUMP, ...SIT, ...TUCK]) {
        expect(structure(pose[key])).toBe(structure(JUMP[0][key]));
      }
    }
  });

  it('도약과 착지 시점, 모니터와 프로필의 종료 자세를 각 시계에 맞춘다', () => {
    const stage = STAGES[1];
    const intro = planFlight(stage, 0, 'intro', 0);
    expect(poseFrame(intro, -intro.duration - ANTICIPATION)).toBeCloseTo(1);
    expect(poseFrame(intro, -intro.duration)).toBe(13);
    expect(poseFrame(intro, -intro.duration / 2)).toBeCloseTo(18);
    for (const flight of [
      intro,
      planFlight(stage, 1, 'down', 640),
      planFlight(stage, 2, 'up', 1300),
    ]) {
      expect(poseFrame(flight, 0)).toBe(31);
      expect(poseFrame(flight, 0.16)).toBe(36);
      const end = flight === intro ? MONITOR_HANDOFF[0] : HANDOFF[0];
      expect(poseFrame(flight, end)).toBe(48);
      let previous = 0;
      for (let t = -flight.duration; t <= end; t += 1 / 120) {
        const frame = poseFrame(flight, t);
        expect(frame).toBeGreaterThanOrEqual(previous);
        previous = frame;
      }
    }
  });
});
