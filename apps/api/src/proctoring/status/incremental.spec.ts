import { FRONT_WINDOW_MS, type RecordingChannel } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { findFlags } from '../flags/find-flags.js';
import { findRecordingGaps } from '../recording-gaps.js';
import { canChangeFlags, NEARBY_MS } from './segment-facts.js';

const START = Date.parse('2026-12-28T09:00:00.000Z');
/** 정면을 정하는 10분보다 길게 이어진다. */
const SEGMENT_COUNT = 75;
const CHANNELS = ['camera', 'screen', 'phone'] as const;

interface Segment {
  readonly channel: RecordingChannel;
  readonly startedAt: Date;
  readonly durationMs: number;
  readonly faceCounts: (number | null)[] | null;
  readonly faceSimilarity: number | null;
  readonly headYaws: (number | null)[] | null;
}

/** 다시 돌려도 같은 순서가 나오는 난수 */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

/** 얼굴이 사라지고, 고개를 돌리고, 녹화가 비고, 조각이 겹치거나 순서가 바뀌어 도착하는 응시 하나 */
function createArrivals(random: () => number): Segment[] {
  const arrivals: { readonly at: number; readonly segment: Segment }[] = [];
  // 웹캠이 옆에 있는 사람도 있다.
  const front = (random() - 0.5) * 70;
  for (const channel of CHANNELS) {
    let turned = 0;
    let startMs = random() * 1500;
    let faces = 1;
    for (let index = 0; index < SEGMENT_COUNT; index++) {
      const durationMs = 9000 + random() * 2000;
      if (random() < 0.05) {
        startMs += random() * 60_000;
      }
      const faceCounts = Array.from({ length: 10 }, () => {
        if (random() < 0.03) {
          faces = random() < 0.5 ? 1 : Math.floor(random() * 3);
        }
        return random() < 0.02 ? null : faces;
      });
      const headYaws = faceCounts.map((count) => {
        if (random() < 0.02) {
          turned = random() < 0.6 ? 0 : (random() - 0.5) * 140;
        }
        const yaw = front + turned + (random() - 0.5) * 16;
        return count === 1
          ? Math.max(-90, Math.min(90, Math.round(yaw)))
          : null;
      });
      const isCamera = channel === 'camera';
      arrivals.push({
        at: startMs + durationMs + (random() < 0.1 ? random() * 40_000 : 300),
        segment: {
          channel,
          startedAt: new Date(START + startMs),
          durationMs,
          faceCounts: isCamera ? faceCounts : null,
          faceSimilarity: isCamera && random() < 0.9 ? random() : null,
          headYaws: isCamera ? headYaws : null,
        },
      });
      // 조각을 바꿀 때 조금 겹치거나 벌어진다.
      startMs += durationMs + (random() - 0.5) * 800;
    }
  }
  return arrivals.toSorted((a, b) => a.at - b.at).map(({ segment }) => segment);
}

function computeFlags(segments: readonly Segment[]): string {
  const startedAt = new Date(START);
  return JSON.stringify(
    findFlags({
      startedAt,
      endedAt: null,
      now: new Date(START + 3_600_000),
      events: [],
      cameraSegments: segments.filter(({ channel }) => channel === 'camera'),
      gaps: findRecordingGaps({
        startedAt,
        endedAt: null,
        channels: CHANNELS,
        segments,
      }),
    }),
  );
}

test('다시 계산하지 않고 넘긴 조각은 전체를 다시 계산해도 의심 장면을 바꾸지 않는다', () => {
  let skipped = 0;
  let recomputed = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const received: Segment[] = [];
    let flags = computeFlags(received);
    for (const segment of createArrivals(createRandom(seed))) {
      const nearby = received.filter(
        ({ channel, startedAt }) =>
          Math.abs(+startedAt - +segment.startedAt) <=
          (channel === 'camera' && segment.channel === 'camera'
            ? FRONT_WINDOW_MS
            : NEARBY_MS),
      );
      const canChange = canChangeFlags(segment, nearby, {
        startedAt: new Date(START),
        endedAt: null,
        channels: CHANNELS,
      });
      received.push(segment);
      const next = computeFlags(received);
      if (canChange) {
        recomputed++;
      } else {
        skipped++;
        expect(next, `seed ${seed}`).toBe(flags);
      }
      flags = next;
    }
  }
  // 둘 다 충분히 나와야 뜻이 있는 시험이다.
  expect(skipped).toBeGreaterThan(2000);
  expect(recomputed).toBeGreaterThan(1000);
}, 30_000);
