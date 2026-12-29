import type { LiveRequest } from '@project-c/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LiveSender } from './live-sender';

let connections: FakeConnection[];

class FakeSender {
  track: unknown = null;
  parameters = { encodings: [{}] };
  replaceTrack = async (track: unknown) => {
    this.track = track;
  };
  getParameters = () => this.parameters;
  setParameters = async (parameters: { encodings: object[] }) => {
    this.parameters = parameters;
  };
}

class FakeConnection extends EventTarget {
  iceGatheringState = 'complete';
  connectionState = 'new';
  localDescription = { sdp: '답' };
  transceivers = [0, 1, 2].map(() => ({
    sender: new FakeSender(),
    direction: 'recvonly',
  }));
  constructor() {
    super();
    connections.push(this);
  }
  setRemoteDescription = vi.fn(async () => undefined);
  setLocalDescription = async () => undefined;
  getTransceivers = () => this.transceivers;
  close = vi.fn();
}

const createRequest = (id: string, offer: string | null): LiveRequest => ({
  id,
  offer,
  route: { iceServers: [], iceTransportPolicy: 'all' },
});
const track = (name: string) => name as unknown as MediaStreamTrack;
const sendAnswer = vi.fn(async () => undefined);
const onWatched = vi.fn();
const listTracks = ({ transceivers }: FakeConnection) =>
  transceivers.map(({ sender }) => sender.track);

beforeEach(() => {
  connections = [];
  sendAnswer.mockReset();
  onWatched.mockReset();
  vi.stubGlobal('RTCPeerConnection', FakeConnection);
  vi.stubGlobal('reportError', vi.fn());
});

afterEach(() => vi.unstubAllGlobals());

test('담당자의 요청에 한 번만 답하고, 정한 순서와 크기로 보낸다', async () => {
  const sender = new LiveSender('computer', sendAnswer, onWatched);
  sender.setTracks({ screen: track('화면'), camera: track('웹캠') });
  sender.update(createRequest('가', '제안'));
  sender.update(createRequest('가', '제안'));
  await vi.waitFor(() =>
    expect(sendAnswer).toHaveBeenCalledExactlyOnceWith('가', '답'),
  );
  // 서버가 답을 받은 뒤에는 제안을 다시 주지 않는다.
  sender.update(createRequest('가', null));

  expect(connections).toHaveLength(1);
  const [connection] = connections;
  expect(listTracks(connection)).toEqual(['화면', '웹캠', null]);
  expect(
    connection.transceivers.map(({ direction, sender: { parameters } }) => [
      direction,
      parameters.encodings,
    ]),
  ).toEqual([
    ['sendonly', [{ maxBitrate: 800_000 }]],
    ['sendonly', [{ maxBitrate: 300_000 }]],
    ['sendonly', [{ maxBitrate: 32_000 }]],
  ]);
  expect(connection.close).not.toHaveBeenCalled();
});

test('화면을 다시 공유하면 연결을 유지한 채 영상만 바꾼다', async () => {
  const sender = new LiveSender('computer', sendAnswer, onWatched);
  sender.setTracks({ screen: track('화면') });
  sender.update(createRequest('가', '제안'));
  await vi.waitFor(() => expect(sendAnswer).toHaveBeenCalledOnce());

  sender.setTracks({ screen: null });
  expect(listTracks(connections[0])[0]).toBeNull();
  sender.setTracks({ screen: track('새 화면') });
  expect(listTracks(connections[0])[0]).toBe('새 화면');
  expect(connections).toHaveLength(1);
});

test('담당자가 그만 보면 멈추고, 다시 보면 새로 연결한다', async () => {
  const sender = new LiveSender('phone', sendAnswer, onWatched);
  sender.update(createRequest('가', '제안'));
  await vi.waitFor(() => expect(sendAnswer).toHaveBeenCalledOnce());
  sender.update(null);
  expect(connections[0].close).toHaveBeenCalled();

  sender.update(createRequest('나', '제안'));
  await vi.waitFor(() =>
    expect(sendAnswer).toHaveBeenLastCalledWith('나', '답'),
  );
  expect(connections).toHaveLength(2);
});

test('답을 만드는 사이에 담당자가 떠나면 보내지 않는다', async () => {
  const sender = new LiveSender('phone', sendAnswer, onWatched);
  sender.update(createRequest('가', '제안'));
  sender.update(null);
  await new Promise((resolve) => setTimeout(resolve));
  expect(connections[0].close).toHaveBeenCalled();
  expect(sendAnswer).not.toHaveBeenCalled();
});

test('실패하면 연결을 닫고, 녹화를 멈추게 하는 오류를 던지지 않는다', async () => {
  sendAnswer.mockRejectedValueOnce(new Error('네트워크 끊김'));
  const sender = new LiveSender('phone', sendAnswer, onWatched);
  expect(() => sender.update(createRequest('가', '제안'))).not.toThrow();
  await vi.waitFor(() => expect(connections[0].close).toHaveBeenCalled());
  expect(reportError).toHaveBeenCalledOnce();
});

test('요청을 받을 때와 연결될 때 찍던 조각을 올리게 한다', async () => {
  const sender = new LiveSender('phone', sendAnswer, onWatched);
  sender.update(createRequest('가', '제안'));
  expect(onWatched).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(sendAnswer).toHaveBeenCalledOnce());
  sender.update(createRequest('가', null));
  expect(onWatched).toHaveBeenCalledTimes(1);

  connections[0].connectionState = 'connected';
  connections[0].dispatchEvent(new Event('connectionstatechange'));
  expect(onWatched).toHaveBeenCalledTimes(2);
});
