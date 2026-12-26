import { expect, test, vi } from 'vitest';
import { raiseResolution } from './camera-resolution';

/** 브라우저처럼 설정을 차례대로, 조금 늦게 바꾼다. */
function createCamera() {
  let constraints: MediaTrackConstraints = {
    facingMode: { ideal: 'environment' },
    width: { ideal: 640 },
    height: { ideal: 360 },
  };
  let last = Promise.resolve();
  const applied = vi.fn();
  const track = {
    readyState: 'live',
    getConstraints: () => constraints,
    applyConstraints: (next: MediaTrackConstraints) => {
      applied();
      last = last.then(() => {
        constraints = next;
      });
      return last;
    },
  };
  const stream = { getVideoTracks: () => [track] } as unknown as MediaStream;
  return { stream, track, applied, read: () => last.then(() => constraints) };
}

test('신분증, 책상, 배치를 이어서 찍은 뒤에도 녹화할 때의 해상도로 되돌린다', async () => {
  vi.stubGlobal('reportError', vi.fn());
  const { stream, read } = createCamera();
  const recording = await read();

  const leaveIdCard = raiseResolution(stream);
  expect((await read()).width).toEqual({ ideal: 1920 });
  // 다음 화면은 앞의 화면이 되돌리기를 기다리지 않고 열린다.
  leaveIdCard();
  const leaveDesk = raiseResolution(stream);
  leaveDesk();
  const leavePlacement = raiseResolution(stream);
  expect(await read()).toEqual({
    ...recording,
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  });
  leavePlacement();

  expect(await read()).toEqual(recording);
});

test('이미 멈춘 카메라의 설정은 되돌리지 않는다', () => {
  const { stream, track, applied } = createCamera();
  const leave = raiseResolution(stream);
  track.readyState = 'ended';

  leave();

  expect(applied).toHaveBeenCalledOnce();
});
