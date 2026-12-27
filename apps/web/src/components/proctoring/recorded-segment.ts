import type { FaceCounts, RecordingChannel } from '@project-c/contracts';
import type { RecordedVideo } from './channel-recorder';
import type { StoredSegment } from './upload-store';

/** 녹화한 조각에 이름을 붙여 보낼 수 있는 형식으로 만든다. */
export function createStoredSegment(
  sessionId: string,
  channel: RecordingChannel,
  { video, startedAt, durationMs }: RecordedVideo,
  faceCounts: FaceCounts | null = null,
): StoredSegment {
  const id = crypto.randomUUID();
  return {
    id,
    sessionId,
    segment: {
      id,
      channel,
      startedAt: startedAt.toISOString(),
      durationMs,
      mimeType: video.type.startsWith('video/mp4') ? 'video/mp4' : 'video/webm',
      byteSize: video.size,
      faceCounts,
    },
    video,
  };
}
