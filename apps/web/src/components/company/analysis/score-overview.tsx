import {
  GATES,
  SKILLS,
  type EvaluationGate,
  type Skill,
} from '@project-c/contracts';
import { IconChevronRight, IconStarFilled } from '@tabler/icons-react';
import { Icon } from '@/components/ui/icon';
import { Panel } from '@/components/ui/layout';
import type { AssessmentScore, Score } from '../assessment/scoring';
import { formatScore } from './analysis';

export const GATE_NAMES: Record<EvaluationGate, string> = {
  quality: 'Quality Gate',
  functional: 'Functional Gate',
};
export type ScoreFilter = EvaluationGate | Skill | 'all' | 'pending' | 'unmet';

interface ScoreOverviewProps {
  readonly score: AssessmentScore;
  readonly focusSkills: readonly Skill[];
  readonly filter: ScoreFilter;
  readonly onFilter: (filter: ScoreFilter) => void;
}

function showScore({ points, maxPoints }: Score): string {
  if (!maxPoints) {
    return '—';
  }
  return `${points === null ? '보류' : formatScore(points)} / ${formatScore(maxPoints)}`;
}

export function ScoreOverview({
  score,
  focusSkills,
  filter,
  onFilter,
}: ScoreOverviewProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="title-section">역량별 점수</h2>
          <span className="text-caption text-muted flex items-center gap-1">
            <Icon icon={IconStarFilled} size={16} className="text-blue" />
            중점 역량 · 각 100점 만점
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 md:gap-x-6">
          {SKILLS.map((skill) => {
            const { percent, maxPoints } = score.skills[skill];
            const isFocus = focusSkills.includes(skill);
            return (
              <button
                key={skill}
                className="rounded-control hover:bg-soft aria-pressed:bg-blue-bg flex min-w-0 flex-col justify-center gap-2 p-2.5 text-left"
                aria-pressed={filter === skill}
                onClick={() => onFilter(skill)}
              >
                <span className="flex w-full flex-wrap items-center justify-between gap-1">
                  <span className="label-button inline-flex items-center gap-1">
                    {isFocus && (
                      <>
                        <Icon
                          icon={IconStarFilled}
                          className="text-blue"
                          size={16}
                        />
                        <span className="visually-hidden">중점 역량 </span>
                      </>
                    )}
                    {skill}
                  </span>
                  <strong className="number-score text-ink tabular-nums">
                    {!maxPoints
                      ? '—'
                      : percent === null
                        ? '보류'
                        : formatScore(percent)}
                  </strong>
                </span>
                <span className="bg-track rounded-small h-(--progress-height) w-full overflow-hidden">
                  <span
                    className={
                      isFocus ? 'bg-blue block h-full' : 'bg-dim block h-full'
                    }
                    style={{ width: `${percent ?? 0}%` }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </Panel>
      <Panel>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="title-section">총점</h2>
          <span className="title-section text-ink tabular-nums">
            {showScore(score.total)}
          </span>
        </div>
        <div className="divide-line-row mt-3 divide-y">
          {GATES.map((gate) => {
            const result = score.gates[gate];
            const misses = score.unmet.filter(
              (item) => item.criterion.gate === gate,
            ).length;
            return (
              <button
                key={gate}
                aria-pressed={filter === gate}
                onClick={() => onFilter(gate)}
                className="hover:bg-soft aria-pressed:bg-blue-bg flex w-full items-center justify-between gap-2 px-2 py-3 text-left"
              >
                <span>
                  <span className="label-field block">{GATE_NAMES[gate]}</span>
                  <span className="text-caption text-muted block">
                    {!result.maxPoints
                      ? '배점 없음'
                      : result.points === null
                        ? '판정 보류'
                        : '채점 완료'}
                    {misses > 0 && ` · 필수 미충족 ${misses}건`}
                  </span>
                </span>
                <span className="label-field flex items-center gap-1 tabular-nums">
                  {showScore(result)}
                  <Icon icon={IconChevronRight} size={16} />
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-caption text-muted mt-2">
          두 Gate의 점수를 합산합니다.
        </p>
      </Panel>
    </div>
  );
}
