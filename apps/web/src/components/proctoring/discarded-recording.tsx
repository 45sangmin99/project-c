'use client';

import type { ProctoringRecord } from '@project-c/contracts';
import { SceneList } from './flags/scene-list';
import { SceneTimeline } from './flags/scene-timeline';
import { createPlayback } from './playback';
import { describeFiles } from './retention/retention-text';

interface DiscardedRecordingProps {
  readonly record: ProctoringRecord;
  /** 담당자가 볼 때만 장면마다 고른 판단을 보여 준다. */
  readonly canJudge: boolean;
}

/** 영상을 폐기한 기록. 언제 왜 폐기했는지와, 남아 있는 장면과 판단을 보여 준다. */
export function DiscardedRecording({
  record,
  canJudge,
}: DiscardedRecordingProps) {
  const playback = createPlayback(record);
  return (
    <>
      <p className="mt-4 rounded-control bg-soft px-5 py-4 leading-[1.7] text-ink">
        {describeFiles(record.files, Date.now())}
      </p>
      <SceneTimeline playback={playback} />
      <SceneList
        sessionId={record.id}
        playback={playback}
        canJudge={canJudge}
      />
    </>
  );
}
