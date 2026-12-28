import { useMotionValue, useTransform, type MotionValue } from 'motion/react';
import { ORCA_DONE } from './orca-timing';
import { SCENES, type Flight, type Scene } from './journey';

export interface Playback {
  readonly flight: MotionValue<Flight | null>;
  readonly time: MotionValue<number>;
  readonly visited: MotionValue<number>;
  readonly resting: MotionValue<Scene | null>;
  readonly reduced: boolean;
}

export function usePlayback(reduced: boolean): Playback {
  const flight = useMotionValue<Flight | null>(null);
  const time = useMotionValue(ORCA_DONE);
  const visited = useMotionValue(-1);
  const resting = useMotionValue<Scene | null>(null);
  return { flight, time, visited, resting, reduced };
}

export interface SceneProps {
  readonly time: MotionValue<number>;
  readonly content: MotionValue<number>;
}

const WAITING = -1.5;

export function useArrival(
  { flight, time, visited, resting, reduced }: Playback,
  scene: Scene,
): SceneProps {
  const index = SCENES.indexOf(scene);
  const arrival = useTransform(() => {
    const current = flight.get();
    const elapsed = time.get();
    const previous = resting.get();
    if (reduced || previous === scene) {
      return ORCA_DONE;
    }
    return current?.anchor.scene === scene ? elapsed : WAITING;
  });
  const content = useTransform(() => {
    const elapsed = arrival.get();
    const last = visited.get();
    return reduced || last >= index ? ORCA_DONE : elapsed;
  });
  return { time: arrival, content };
}
