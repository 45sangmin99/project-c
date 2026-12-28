import { useState } from 'react';
import { type Assessment, type Criterion } from '@project-c/contracts';
import { IconFileText, IconLock } from '@tabler/icons-react';
import { toTrialExam } from '../assessment/trial-exam';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Note } from '../../ui/layout';

interface ProblemReviewProps {
  readonly assessment: Assessment;
  readonly onChange: (assessment: Assessment) => void;
}

export function ProblemReview({ assessment, onChange }: ProblemReviewProps) {
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState(true);
  const trial = toTrialExam(assessment);
  const problem = trial.problems[index];
  const original = assessment.problems[index];
  function changeCriterion(updated: Criterion): void {
    onChange({
      ...assessment,
      problems: assessment.problems.map((item) =>
        item.id !== problem.id
          ? item
          : {
              ...item,
              criteria: item.criteria.map((criterion) =>
                criterion.id === updated.id ? updated : criterion,
              ),
            },
      ),
    });
  }
  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center gap-2">
        {trial.problems.length > 1 &&
          trial.problems.map((item, i) => (
            <Button
              key={item.id}
              size="small"
              aria-pressed={index === i}
              variant={index === i ? 'subtle' : 'secondary'}
              onClick={() => setIndex(i)}
            >
              문제 {i + 1}
            </Button>
          ))}
        <div className="flex flex-wrap gap-2 md:ms-auto">
          <Button
            size="small"
            aria-pressed={preview}
            variant={preview ? 'subtle' : 'secondary'}
            onClick={() => setPreview(true)}
          >
            응시자 미리보기
          </Button>
          <Button
            size="small"
            aria-pressed={!preview}
            variant={!preview ? 'subtle' : 'secondary'}
            onClick={() => setPreview(false)}
          >
            <Icon icon={IconLock} size={16} />
            담당자용 채점 기준
          </Button>
        </div>
      </div>
      <div className="grid gap-2">
        <span className="text-caption text-muted">
          {original.source === 'model' ? 'Raon 생성 과제' : '로컬 예시 과제'} ·
          예상 {original.estimatedMinutes}분
        </span>
        <h3 className="title-sub">{problem.title}</h3>
        <p className="whitespace-pre-wrap">{problem.scenario}</p>
      </div>
      {preview ? (
        <>
          <div className="grid gap-2">
            <h3 className="label-field">과제 안내</h3>
            <p className="whitespace-pre-wrap">{problem.instructions}</p>
            <p>
              <b>제출물</b>　{problem.deliverables.join(' · ')}
            </p>
          </div>
          {problem.requirements.length > 0 && (
            <div className="rounded-panel bg-note-bg p-4 text-note-ink">
              <h3 className="label-field mb-2">필수 요구사항</h3>
              <ul className="grid gap-1">
                {problem.requirements.map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="min-w-0">
            <h3 className="label-field mb-2">
              업무 자료 {problem.resources.length}개
            </h3>
            {problem.resources.map((resource) => (
              <details
                key={resource.name}
                className="border-t border-line-row py-3"
              >
                <summary className="cursor-pointer text-cell">
                  <Icon
                    icon={IconFileText}
                    className="mx-2 inline align-middle text-muted"
                  />
                  {resource.name}
                </summary>
                <pre className="text-cell mt-3 max-h-40 overflow-auto rounded-control bg-soft p-3 whitespace-pre-wrap">
                  {resource.content}
                </pre>
              </details>
            ))}
          </div>
        </>
      ) : (
        <>
          <Note>
            필수 항목은 이름만 응시자에게 표시합니다. 최소 충족률 미달 시 총점은
            유지하고 담당자가 탈락 여부를 검토합니다.
          </Note>
          <div>
            <h3 className="label-field mb-2">숨은 검사 조건</h3>
            {original.hiddenConditions.map((text) => (
              <p key={text} className="text-cell">
                {text}
              </p>
            ))}
            {original.checks && (
              <details className="mt-3 text-cell">
                <summary className="cursor-pointer text-blue-hover">
                  모의 채점에 쓸 결과물 단서
                </summary>
                <p className="text-caption my-2 text-muted">
                  각 항목에서 하나 이상의 표현이 제출물에 포함되면 25%를
                  인정합니다. 발행 전에 지문과 검사 조건이 맞는지 확인하세요.
                </p>
                {original.checks.map((check, index) => (
                  <p key={index}>
                    <b>{check.label}</b> · {check.alternatives.join(' / ')}
                  </p>
                ))}
              </details>
            )}
          </div>
          <div className="grid gap-1">
            {original.criteria.map((item) => (
              <section
                key={item.id}
                className="grid gap-2 border-t border-line py-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-caption text-muted">
                    {item.skill} · {item.axis} ·{' '}
                    {item.gate === 'quality' ? 'Quality' : 'Functional'} Gate
                  </span>
                  <strong className="text-ink">{item.maxPoints}점</strong>
                </div>
                <h3 className="label-field">{item.name}</h3>
                <p className="text-cell">{item.scoringGuide}</p>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <label className="flex cursor-pointer gap-2 text-cell">
                    <input
                      type="checkbox"
                      aria-label={`${item.name} 필수 항목`}
                      checked={item.isMandatory}
                      onChange={(event) =>
                        changeCriterion({
                          ...item,
                          isMandatory: event.target.checked,
                        })
                      }
                    />
                    필수 항목
                  </label>
                  {item.isMandatory && (
                    <label className="flex items-center gap-2 text-cell">
                      최소 충족률
                      <input
                        type="number"
                        min={0}
                        max={100}
                        aria-label={`${item.name} 최소 충족률`}
                        className="min-h-control-sm w-20 rounded-control border border-input-border bg-surface px-2 text-ink"
                        value={item.minimumPassRate}
                        onChange={(event) =>
                          changeCriterion({
                            ...item,
                            minimumPassRate: Math.min(
                              100,
                              Math.max(0, Number(event.target.value)),
                            ),
                          })
                        }
                      />
                      %
                    </label>
                  )}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
