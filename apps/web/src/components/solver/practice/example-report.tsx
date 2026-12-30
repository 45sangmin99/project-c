'use client';
import type { exampleRounds } from '@/lib/server/replays/example-rounds';
import { ResultCoach } from './result-coach';
import type { ReplayCase } from '@/lib/server/replays/catalog';
import { axes } from '../../report/triangle-scores';
import { ResultLayout } from './file-panes';
import { CoachingReport } from './coaching-report';

export function ExampleReport({
  entries,
  selectedRound,
  title,
  problemId,
  caseId,
  analysis,
  score,
  maximum,
}: {
  selectedRound: number;
  entries: ReturnType<typeof exampleRounds>;
  title: string;
  problemId: string;
  caseId: string;
  analysis: ReplayCase['analysis'];
  score: number;
  maximum: number;
}) {
  const selected = entries.findIndex((r) => r.round === selectedRound);
  return (
    <ResultLayout
      heading={title}
      title={
        (entries.length > 1 ? entries.length + '회차 · ' : '') +
        '공개 풀이 재구성 · 자체 채점 ' +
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
              entry.round === entries.length
                ? {
                    기술: analysis.기술.feedback,
                    의도: analysis.의도.feedback,
                    인지: analysis.인지.feedback,
                  }
                : { 기술: entry.next, 의도: entry.next, 인지: entry.next }
            }
          />
        )}
        entries={entries}
        current={selected >= 0 ? selected : entries.length - 1}
        exampleId={caseId}
      />
      <details className="text-cell">
        <summary className="cursor-pointer">공개 풀이 역량별 환산 기준</summary>
        <p className="my-2">
          세 번의 자체 채점에서 공통으로 받은 기본 항목 점수를 역량별로 묶어
          100점 만점으로 환산했어요. 총점은 추가 구현을 포함한 세 번의
          평균이에요.
        </p>
        {axes.map((axis) => (
          <p key={axis}>
            {axis}　{analysis[axis].basis}
          </p>
        ))}
      </details>
    </ResultLayout>
  );
}
