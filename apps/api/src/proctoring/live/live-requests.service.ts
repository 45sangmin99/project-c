import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { LiveDevice, LiveRequest, LiveRoute } from '@project-c/contracts';
import { createLiveRoute, readLiveRouteSettings } from './live-route.js';

interface OpenLive {
  readonly sessionId: string;
  readonly device: LiveDevice;
  readonly offer: string;
  readonly onAnswer: (answer: string) => void;
}

interface WaitingLive extends OpenLive {
  readonly id: string;
  isAnswered: boolean;
}

/**
 * 담당자와 응시자의 기기가 WebRTC로 연결할 정보를 주고받게 한다. 영상은 이 서버를 거치지 않는다.
 * 담당자가 보고 있는 동안에만 메모리에 두므로 API가 한 대일 때만 된다. 여러 대로 늘리면 함께 쓰는 저장소가 필요하다.
 */
@Injectable()
export class LiveRequests {
  private readonly settings = readLiveRouteSettings(process.env);
  private readonly requests = new Map<string, WaitingLive>();

  createRoute(): LiveRoute {
    return createLiveRoute(this.settings, Date.now());
  }

  /** 응시자의 기기 하나는 한 번에 한 화면에만 보낸다. 이미 보고 있으면 null, 아니면 그만 볼 때 부를 함수를 돌려준다. */
  open(live: OpenLive): (() => void) | null {
    const key = createKey(live.sessionId, live.device);
    if (this.requests.has(key)) {
      return null;
    }
    const waiting: WaitingLive = {
      ...live,
      id: randomUUID(),
      isAnswered: false,
    };
    this.requests.set(key, waiting);
    return () => {
      if (this.requests.get(key) === waiting) {
        this.requests.delete(key);
      }
    };
  }

  find(sessionId: string, device: LiveDevice): LiveRequest | null {
    const live = this.requests.get(createKey(sessionId, device));
    return live
      ? {
          id: live.id,
          offer: live.isAnswered ? null : live.offer,
          route: this.createRoute(),
        }
      : null;
  }

  /** 담당자가 그사이에 화면을 닫았거나 이미 답했으면 false다. */
  answer(
    sessionId: string,
    device: LiveDevice,
    { id, answer }: { readonly id: string; readonly answer: string },
  ): boolean {
    const live = this.requests.get(createKey(sessionId, device));
    if (live?.id !== id || live.isAnswered) {
      return false;
    }
    live.isAnswered = true;
    live.onAnswer(answer);
    return true;
  }
}

function createKey(sessionId: string, device: LiveDevice): string {
  return `${sessionId}:${device}`;
}
