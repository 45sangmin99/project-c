import {
  SKILLS,
  type Assessment,
  type GeneratedProblem,
} from '@project-c/contracts';
import { useState } from 'react';
import { IconClock } from '@tabler/icons-react';
import { TextButton } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { remainingOptions, toggleProblem } from './local-planner';
import { PlanEditor } from './plan-editor';

interface ProposalOptionsProps {
  readonly assessment: Assessment;
  readonly onChange: (assessment: Assessment) => void;
}

export function ProposalOptions({
  assessment,
  onChange,
}: ProposalOptionsProps) {
  const [edit, setEdit] = useState<GeneratedProblem | 'weights' | null>(null);
  const problems = assessment.problems;
  const unselected = remainingOptions(assessment);
  return (
    <div className="grid min-w-0 gap-6">
      <div>
        <h3 className="label-field">추천 역량과 관찰할 행동</h3>
        {assessment.expectations.map((item) => (
          <div key={item.id} className="mt-3 flex items-start gap-3">
            <span className="label-button shrink-0 rounded-control bg-blue-bg px-2 py-1 text-blue-hover">
              {item.skills.join(' · ')}
            </span>
            <div>
              <p className="text-cell">“{item.description}”</p>
              <p className="text-caption mt-1 text-muted">{item.reasoning}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-3">
        <div className="flex items-center justify-between">
          <h3 className="label-field">역량별 배점</h3>
          <TextButton onClick={() => setEdit('weights')}>
            가중치 조정
          </TextButton>
        </div>
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
          {SKILLS.map((skill) => (
            <div
              key={skill}
              className={
                assessment.focusSkills.includes(skill)
                  ? 'rounded-control bg-blue-bg p-2 text-blue-hover'
                  : 'rounded-control bg-soft p-2'
              }
            >
              <p className="text-caption">{skill}</p>
              <b className="tabular-nums">{assessment.weights[skill]}점</b>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h3 className="label-field">
          문제 상황 선택 · {problems.length}개 선택
        </h3>
        <p className="text-cell mt-1 mb-3 text-muted">
          한 가지 이상 선택하세요. 선택한 문제에 역량별 배점을 나누어
          적용합니다.
        </p>
        <div className="grid gap-3">
          {[...problems, ...unselected].map((problem) => {
            const selected = problems.some((item) => item.id === problem.id);
            return (
              <div
                key={problem.id}
                className={
                  selected
                    ? 'grid gap-2 rounded-panel border border-blue bg-blue-selected p-4'
                    : 'grid gap-2 rounded-panel border border-line p-4'
                }
              >
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={selected && problems.length === 1}
                    onChange={() =>
                      onChange(toggleProblem(assessment, problem))
                    }
                  />
                  <span className="label-field text-ink">{problem.title}</span>
                </label>
                <p className="text-cell whitespace-pre-wrap">
                  {problem.scenario}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-caption flex items-center gap-1 text-muted">
                    <Icon icon={IconClock} size={16} />
                    {problem.source === 'model'
                      ? 'Raon 생성 · '
                      : '로컬 예시 · '}
                    {problem.estimatedMinutes}분 · 자료{' '}
                    {problem.resources.length}개 · {problem.deliverables[0]}
                  </span>
                  {selected && (
                    <TextButton onClick={() => setEdit(problem)}>
                      수정 요청
                    </TextButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {edit && (
        <PlanEditor
          problem={edit === 'weights' ? undefined : edit}
          assessment={assessment}
          onCancel={() => setEdit(null)}
          onApply={(value) => {
            onChange(value);
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}
