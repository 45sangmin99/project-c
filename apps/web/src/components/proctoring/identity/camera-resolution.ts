/** 신분증의 글자와 책상 위의 작은 물건을 알아볼 수 있는 해상도 */
const PHOTO_RESOLUTION: MediaTrackConstraints = {
  width: { ideal: 1920 },
  height: { ideal: 1080 },
};

/**
 * 카메라마다 녹화할 때의 설정. 해상도는 늦게 바뀌므로, 화면을 이어서 열면 앞의 화면이 되돌리기 전의
 * 높은 해상도가 읽힌다. 처음 높일 때 한 번만 읽어 둔다.
 */
const recordingConstraints = new WeakMap<
  MediaStreamTrack,
  MediaTrackConstraints
>();

/**
 * 신분증, 책상, 배치를 찍는 동안만 해상도를 높인다. 녹화할 때의 해상도로 되돌리는 함수를 돌려준다.
 * iPhone은 카메라를 한 번에 하나만 열므로 새로 열지 않고 쓰던 카메라의 설정을 바꾼다.
 */
export function raiseResolution(stream: MediaStream): () => void {
  const [track] = stream.getVideoTracks();
  const recording = recordingConstraints.get(track) ?? track.getConstraints();
  recordingConstraints.set(track, recording);
  // 바꾸지 못해도 지금 해상도로 찍을 수 있다. 흐리면 응시자가 확인하고 다시 찍는다.
  track
    .applyConstraints({ ...recording, ...PHOTO_RESOLUTION })
    .catch(reportError);
  return () => {
    // 카메라를 바꾸거나 껐으면 되돌릴 것이 없다. 멈춘 트랙의 설정을 바꾸면 브라우저가 실패로 답한다.
    if (track.readyState === 'live') {
      track.applyConstraints(recording).catch(reportError);
    }
  };
}
