import type { LiveDevice, RecordingChannel } from '@project-c/contracts';

export type LiveTrackName = RecordingChannel | 'microphone';

/** 기기마다 보내는 영상과 소리의 순서. 담당자가 이 순서로 자리를 만들고 응시자가 같은 순서로 채운다. */
export const LIVE_TRACKS: Readonly<
  Record<LiveDevice, readonly LiveTrackName[]>
> = {
  computer: ['screen', 'camera', 'microphone'],
  phone: ['phone'],
};

/** STUN이나 TURN 서버가 답하지 않아도 이만큼만 기다린다. */
const GATHERING_MS = 2000;

/** 연결할 수 있는 주소를 모아 한 번에 보낼 수 있게 한다. */
export async function describeConnection(
  connection: RTCPeerConnection,
): Promise<string> {
  await waitForCandidates(connection);
  const sdp = connection.localDescription?.sdp;
  if (!sdp) {
    throw new Error('실시간 연결 정보를 만들지 못했습니다.');
  }
  return sdp;
}

function waitForCandidates(connection: RTCPeerConnection): Promise<void> {
  return new Promise((resolve) => {
    function finish(): void {
      clearTimeout(timer);
      connection.removeEventListener('icegatheringstatechange', check);
      resolve();
    }
    function check(): void {
      if (connection.iceGatheringState === 'complete') {
        finish();
      }
    }
    const timer = setTimeout(finish, GATHERING_MS);
    connection.addEventListener('icegatheringstatechange', check);
    check();
  });
}
