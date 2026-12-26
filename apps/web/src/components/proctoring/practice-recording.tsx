'use client';

import { useState } from 'react';
import { Button } from '../ui/button';
import { deleteLastPractice, useProctoring } from './proctoring-session';
import { RecordingReview } from './recording-review';

/** 감독을 켜고 연습했을 때만 보인다. 본인만 보고 지울 수 있다. */
export function PracticeRecording() {
  const { active, lastPracticeId, upload } = useProctoring();
  const [message, setMessage] = useState<string | null>(null);
  const isFinishing = active?.mode === 'practice' || !upload.isComplete;

  async function remove(id: string): Promise<void> {
    try {
      await deleteLastPractice(id);
    } catch (error) {
      reportError(error);
      setMessage('지우지 못했습니다. 다시 눌러 주세요.');
    }
  }

  if (lastPracticeId === null && !isFinishing) {
    return null;
  }
  return (
    <section
      aria-labelledby="practice-recording"
      className="my-5 rounded-panel border border-line px-6 py-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="practice-recording" className="title-section">
            감독 기록
          </h2>
          <p className="text-chat mt-1">
            나만 볼 수 있습니다. 점수에는 넣지 않습니다.
          </p>
        </div>
        {lastPracticeId !== null && !isFinishing && (
          <Button
            size="small"
            variant="danger"
            onClick={() => {
              remove(lastPracticeId).catch(reportError);
            }}
          >
            영상 지우기
          </Button>
        )}
      </div>
      <p role="alert" className="text-chat mt-2 text-red empty:hidden">
        {message}
      </p>
      {lastPracticeId === null || isFinishing ? (
        <p role="status" className="text-chat mt-2">
          영상을 보내고 있습니다. 다 보내면 여기에서 볼 수 있습니다.
        </p>
      ) : (
        <RecordingReview source={{ type: 'session', id: lastPracticeId }} />
      )}
    </section>
  );
}
