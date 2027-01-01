import { createHmac } from 'node:crypto';
import { liveRouteSchema } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { createLiveRoute, readLiveRouteSettings } from './live-route.js';

test('아무것도 정하지 않으면 외부 서버에 묻지 않고 직접 연결한다', () => {
  expect(createLiveRoute(readLiveRouteSettings({}), 0)).toEqual({
    iceServers: [],
    iceTransportPolicy: 'all',
  });
  expect(
    createLiveRoute(readLiveRouteSettings({ STUN_URLS: 'stun:a, stun:b' }), 0),
  ).toEqual({
    iceServers: [{ urls: ['stun:a', 'stun:b'] }],
    iceTransportPolicy: 'all',
  });
});

test('TURN 서버가 있으면 그 서버만 거치고, 비밀번호는 4시간 뒤에 끝난다', () => {
  const settings = readLiveRouteSettings({
    STUN_URLS: 'stun:a',
    TURN_URLS: 'turn:a?transport=udp,turn:a?transport=tcp',
    TURN_SECRET: '비밀',
  });
  const route = liveRouteSchema.parse(createLiveRoute(settings, 1_000_000));

  expect(route.iceTransportPolicy).toBe('relay');
  const [{ urls, username, credential }] = route.iceServers;
  expect(urls).toEqual(['turn:a?transport=udp', 'turn:a?transport=tcp']);
  expect(username).toMatch(/^15400:/);
  expect(credential).toBe(
    createHmac('sha1', '비밀')
      .update(username ?? '')
      .digest('base64'),
  );
  expect(JSON.stringify(route)).not.toContain('비밀');
});

test('비밀값 없이 TURN 서버만 정하면 켜지지 않는다', () => {
  expect(() => readLiveRouteSettings({ TURN_URLS: 'turn:a' })).toThrow(
    'TURN_SECRET',
  );
});
