import type { LiveDevice, LiveRequest } from '@project-c/contracts';
import {
  describeConnection,
  LIVE_TRACKS,
  type LiveTrackName,
} from './live-connection';

/** 녹화와 함께 올려야 하므로 녹화보다 크게 보내지 않는다. */
const MAX_BITRATES: Readonly<Record<LiveTrackName, number>> = {
  screen: 800_000,
  camera: 300_000,
  microphone: 32_000,
  phone: 300_000,
};

export type LiveTracks = Readonly<
  Partial<Record<LiveTrackName, MediaStreamTrack | null>>
>;

interface Sending {
  readonly id: string;
  readonly connection: RTCPeerConnection;
}

/**
 * 담당자가 보고 있는 동안에만 이 기기의 영상을 실시간으로 보낸다. 녹화와는 따로 움직여, 실패해도 녹화는 이어진다.
 */
export class LiveSender {
  private sending: Sending | null = null;
  private tracks: LiveTracks = {};

  constructor(
    private readonly device: LiveDevice,
    private readonly sendAnswer: (
      liveId: string,
      answer: string,
    ) => Promise<void>,
    /** 담당자가 보기 시작했다. 찍고 있던 조각을 바로 올려 직전 장면도 볼 수 있게 한다. */
    private readonly onWatched: () => void,
  ) {}

  /** 카메라나 화면을 다시 연결하면 보내던 영상도 바꾼다. */
  setTracks(tracks: LiveTracks): void {
    this.tracks = tracks;
    if (this.sending) {
      this.fill(this.sending.connection).catch(reportError);
    }
  }

  /** 서버에 상태를 알릴 때마다 받은 요청을 넘긴다. 요청이 없으면 담당자가 그만 본 것이다. */
  update(request: LiveRequest | null): void {
    if (request === null) {
      this.close();
    } else if (request.offer !== null && request.id !== this.sending?.id) {
      this.close();
      this.answer(request, request.offer).catch((error: unknown) => {
        reportError(error);
        if (this.sending?.id === request.id) {
          this.close();
        }
      });
    }
  }

  close(): void {
    this.sending?.connection.close();
    this.sending = null;
  }

  private async answer(
    { id, route }: LiveRequest,
    offer: string,
  ): Promise<void> {
    const connection = new RTCPeerConnection(route);
    const sending: Sending = { id, connection };
    this.sending = sending;
    this.onWatched();
    connection.addEventListener('connectionstatechange', () => {
      // 담당자가 화면을 닫으면 다음 소식을 기다리지 않고 바로 멈춘다.
      if (connection.connectionState === 'failed') {
        connection.close();
      } else if (connection.connectionState === 'connected') {
        // 연결된 뒤의 영상은 담당자의 브라우저가 갖고 있다. 그 앞까지를 마저 올린다.
        this.onWatched();
      }
    });
    await connection.setRemoteDescription({ type: 'offer', sdp: offer });
    for (const transceiver of connection.getTransceivers()) {
      transceiver.direction = 'sendonly';
    }
    await this.fill(connection);
    await connection.setLocalDescription();
    await this.limitBitrates(connection);
    const answer = await describeConnection(connection);
    if (this.sending === sending) {
      await this.sendAnswer(id, answer);
    }
  }

  private async fill(connection: RTCPeerConnection): Promise<void> {
    const names = LIVE_TRACKS[this.device];
    await Promise.all(
      connection
        .getTransceivers()
        .map(({ sender }, index) =>
          sender.replaceTrack(this.tracks[names[index]] ?? null),
        ),
    );
  }

  private async limitBitrates(connection: RTCPeerConnection): Promise<void> {
    const names = LIVE_TRACKS[this.device];
    await Promise.all(
      connection.getTransceivers().map(({ sender }, index) => {
        const parameters = sender.getParameters();
        for (const encoding of parameters.encodings) {
          encoding.maxBitrate = MAX_BITRATES[names[index]];
        }
        return sender.setParameters(parameters);
      }),
    );
  }
}
