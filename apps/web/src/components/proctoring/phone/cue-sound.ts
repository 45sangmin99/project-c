/**
 * - tick: 곧 찍거나 다음 곳을 비출 때
 * - done: 다 찍었을 때
 */
type Cue = 'tick' | 'done';

const CUES: Readonly<Record<Cue, { frequency: number; seconds: number }>> = {
  tick: { frequency: 880, seconds: 0.12 },
  done: { frequency: 1320, seconds: 0.35 },
};

let context: AudioContext | null = null;

/** 브라우저는 응시자가 화면을 누른 다음에만 소리를 낸다. 누를 때마다 불러도 된다. */
export function prepareSound(): void {
  context ??= new AudioContext();
  if (context.state !== 'running') {
    // 켜지 못하면 소리 없이 이어 간다. 같은 내용이 화면에도 나온다.
    context.resume().catch(() => undefined);
  }
}

/** 화면을 보기 어려울 때 소리와 진동으로 알린다. iPhone은 진동하지 않고, 무음이면 소리도 나지 않는다. */
export function playCue(cue: Cue): void {
  const { frequency, seconds } = CUES[cue];
  if ('vibrate' in navigator) {
    navigator.vibrate(seconds * 1000);
  }
  if (context?.state !== 'running') {
    return;
  }
  const tone = context.createOscillator();
  const volume = context.createGain();
  const endsAt = context.currentTime + seconds;
  tone.frequency.value = frequency;
  volume.gain.setValueAtTime(0.4, context.currentTime);
  // 갑자기 끊으면 튀는 소리가 난다.
  volume.gain.exponentialRampToValueAtTime(0.001, endsAt);
  tone.connect(volume).connect(context.destination);
  tone.start();
  tone.stop(endsAt);
}

export function closeSound(): void {
  const closing = context;
  context = null;
  closing?.close().catch(() => undefined);
}
