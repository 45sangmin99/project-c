import { createHmac, randomUUID } from 'node:crypto';
import type { LiveRoute } from '@project-c/contracts';

/** 시험 하나를 끝까지 볼 수 있는 시간. 연결한 뒤에도 TURN 서버가 이 시간이 지나면 끊는다. */
const CREDENTIAL_SECONDS = 4 * 60 * 60;

export interface LiveRouteSettings {
  readonly stunUrls: readonly string[];
  readonly turnUrls: readonly string[];
  /** coturn의 static-auth-secret */
  readonly turnSecret: string | undefined;
}

export function readLiveRouteSettings(
  env: NodeJS.ProcessEnv,
): LiveRouteSettings {
  const settings: LiveRouteSettings = {
    stunUrls: splitUrls(env.STUN_URLS),
    turnUrls: splitUrls(env.TURN_URLS),
    turnSecret: env.TURN_SECRET || undefined,
  };
  if (settings.turnUrls.length > 0 && settings.turnSecret === undefined) {
    throw new Error('TURN_URLS를 쓰려면 TURN_SECRET도 필요합니다.');
  }
  return settings;
}

/**
 * TURN 서버가 있으면 그 서버만 거치게 한다. 없으면 직접 연결하고, STUN 서버도 없으면 같은 네트워크에서만 연결된다.
 * 비밀번호는 coturn의 use-auth-secret 방식으로 만든다.
 */
export function createLiveRoute(
  { stunUrls, turnUrls, turnSecret }: LiveRouteSettings,
  now: number,
): LiveRoute {
  if (turnUrls.length === 0 || turnSecret === undefined) {
    return {
      iceServers: stunUrls.length > 0 ? [{ urls: [...stunUrls] }] : [],
      iceTransportPolicy: 'all',
    };
  }
  const expiresAt = Math.floor(now / 1000) + CREDENTIAL_SECONDS;
  const username = `${expiresAt}:${randomUUID()}`;
  return {
    iceServers: [
      {
        urls: [...turnUrls],
        username,
        credential: createHmac('sha1', turnSecret)
          .update(username)
          .digest('base64'),
      },
    ],
    iceTransportPolicy: 'relay',
  };
}

/** 쉼표로 나눠 적는다. */
function splitUrls(text: string | undefined): string[] {
  return (text ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter((url) => url !== '');
}
