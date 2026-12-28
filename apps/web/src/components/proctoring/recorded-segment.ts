import type {
  FaceCounts,
  HeadYaws,
  RecordingChannel,
} from '@project-c/contracts';
import type { RecordedVideo } from './channel-recorder';
import type { StoredSegment } from './upload-store';

/** 웹캠에서 확인한 것. 확인하지 못했거나 다른 영상이면 null이다. */
interface SegmentFaces {
  readonly faceCounts: FaceCounts | null;
  readonly faceSimilarity: number | null;
  readonly headYaws: HeadYaws | null;
}

const NO_FACES: SegmentFaces = {
  faceCounts: null,
  faceSimilarity: null,
  headYaws: null,
};

/** 녹화한 조각에 이름을 붙여 보낼 수 있는 형식으로 만든다. */
export function createStoredSegment(
  sessionId: string,
  channel: RecordingChannel,
  { video, startedAt, durationMs }: RecordedVideo,
  { faceCounts, faceSimilarity, headYaws }: SegmentFaces = NO_FACES,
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
      faceSimilarity,
      headYaws,
    },
    video,
  };
}
