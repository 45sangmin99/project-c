import {
  type MonitorMessage,
  monitorMessageSchema,
} from '@project-c/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { openMonitorStream, RequestError } from '../proctoring-api';
import { parseEvents } from '../server-events';
import { watchAttempts } from './watch-attempts';

vi.mock('../proctoring-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../proctoring-api')>()),
  openMonitorStream: vi.fn(),
}));

const serverTime = '2026-12-28T09:00:00.000Z';
const alive: MonitorMessage = { type: 'alive', serverTime };
const snapshot: MonitorMessage = { type: 'snapshot', attempts: [], serverTime };
const encode = (message: MonitorMessage) =>
  `data: ${JSON.stringify(message)}\n\n`;

/** 테스트가 직접 소식을 넣거나 끊는 연결 */
function createConnection() {
  let controller!: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>;
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(created) {
      controller = created;
    },
  });
  vi.mocked(openMonitorStream).mockImplementationOnce(async (_, signal) => {
    signal.addEventListener('abort', () => controller.error(signal.reason));
    return stream;
  });
  return {
    send: (message: MonitorMessage) =>
      controller.enqueue(new TextEncoder().encode(encode(message))),
    end: () => controller.close(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('reportError', vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test('소식이 나뉘어 와도 다 받은 것부터 읽고 나머지는 이어 붙인다', () => {
  const text = encode(snapshot) + encode(alive);
  const first = parseEvents(text.slice(0, -10), monitorMessageSchema);
  expect(first.messages).toEqual([snapshot]);
  expect(
    parseEvents(first.rest + text.slice(-10), monitorMessageSchema),
  ).toEqual({
    messages: [alive],
    rest: '',
  });
});

test('끊기면 알리고 다시 연결해 전체를 새로 받는다', async () => {
  const onMessage = vi.fn();
  const onDisconnected = vi.fn();
  const first = createConnection();
  const second = createConnection();
  const stop = watchAttempts(['1-a'], { onMessage, onDisconnected });
  await vi.advanceTimersByTimeAsync(0);
  first.send(snapshot);
  await vi.advanceTimersByTimeAsync(0);
  expect(onMessage).toHaveBeenLastCalledWith(snapshot);

  first.end();
  await vi.advanceTimersByTimeAsync(0);
  expect(onDisconnected).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1000);
  second.send(snapshot);
  await vi.advanceTimersByTimeAsync(0);
  expect(onMessage).toHaveBeenCalledTimes(2);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(openMonitorStream).toHaveBeenCalledTimes(2);
  expect(onDisconnected).toHaveBeenCalledOnce();
});

test('연결은 남아 있어도 소식이 15초 동안 없으면 끊긴 것으로 본다', async () => {
  const onDisconnected = vi.fn();
  const connection = createConnection();
  const stop = watchAttempts(['1-a'], { onMessage: vi.fn(), onDisconnected });
  await vi.advanceTimersByTimeAsync(0);
  for (let i = 0; i < 3; i++) {
    connection.send(alive);
    await vi.advanceTimersByTimeAsync(14_000);
  }
  expect(onDisconnected).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(onDisconnected).toHaveBeenCalledOnce();
  stop();
});

test('로그인이 만료되었으면 다시 연결하지 않는다', async () => {
  const onDisconnected = vi.fn();
  vi.mocked(openMonitorStream).mockRejectedValue(new RequestError(401));
  watchAttempts(['1-a'], { onMessage: vi.fn(), onDisconnected });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(openMonitorStream).toHaveBeenCalledOnce();
  expect(onDisconnected).not.toHaveBeenCalled();
});
