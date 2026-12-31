'use client';
import type { exampleRounds } from '@/lib/server/replays/example-rounds';
import { CoachingReport } from './coaching-report';
import { ResultCoach } from './result-coach';
import { ResultLayout } from './file-panes';

export function ExampleReport({
  entries,
  selectedRound,
  title,
  problemId,
  caseId,
  score,
  maximum,
}: {
  selectedRound: number;
  entries: ReturnType<typeof exampleRounds>;
  title: string;
  problemId: string;
  caseId: string;
  score: number;
  maximum: number;
}) {
  const selected = entries.findIndex((r) => r.round === selectedRound);
  return (
    <ResultLayout
      heading={title}
      title={
        (entries.length > 1 ? entries.length + '회차 점수 ' : '평가 점수 ') +
        score +
        ' / ' +
        maximum
      }
      problemId={problemId}
    >
      <ResultCoach
        report={(entry) => (
          <CoachingReport
            round={entry.round}
            scores={entry.scores}
            feedback={
              entry.feedback ?? {
                기술: entry.next,
                의도: entry.next,
                인지: entry.next,
              }
            }
          />
        )}
        entries={entries}
        current={selected >= 0 ? selected : entries.length - 1}
        exampleId={caseId}
      />
    </ResultLayout>
  );
}
