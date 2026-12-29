import { useRef, useState, useEffect } from 'react';
import {
  SKILLS,
  type Assessment,
  type GeneratedProblem,
  type Skill,
} from '@project-c/contracts';
import { IconX } from '@tabler/icons-react';
import { changeWeight } from '../../report/skills';
import { Button, IconButton, TextButton } from '../../ui/button';
import { TextArea, Field } from '../../ui/fields';
import { Icon } from '../../ui/icon';
import { revisePlan } from './local-planner';
import { reviseProposal } from './request-proposal';

interface PlanEditorProps {
  readonly assessment: Assessment;
  readonly problem?: GeneratedProblem;
  readonly onCancel: () => void;
  readonly onApply: (value: Assessment) => void;
}

export function PlanEditor({
  assessment,
  problem,
  onCancel,
  onApply,
}: PlanEditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [request, setRequest] = useState('');
  const [revised, setRevised] = useState<Assessment>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  async function revise() {
    if (!problem || !request.trim() || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setError('');
    setPending(true);
    try {
      const next = await reviseProposal(
        assessment,
        problem,
        request,
        controller.signal,
      );
      if (!controller.signal.aborted) setRevised(next);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : 'Raon에 연결할 수 없습니다. 다시 요청해 주세요.',
        );
    } finally {
      requestRef.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }
  const [weights, setWeights] = useState(assessment.weights);
  const [start, setStart] = useState<{
    skill: Skill;
    weights: Assessment['weights'];
  } | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  function move(skill: Skill, value: number): void {
    const base = start?.skill === skill ? start.weights : weights;
    setStart({ skill, weights: base });
    setWeights(changeWeight(base, skill, value));
  }
  const updated = revised?.problems.find((item) => item.id === problem?.id);
  const omitted = assessment.expectations.filter((expectation) =>
    expectation.skills.every((skill) => weights[skill] === 0),
  );
  function apply(): void {
    if (!problem) onApply(revisePlan(assessment, weights));
    else if (revised) onApply(revised);
    else void revise();
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="builder-edit"
      onCancel={onCancel}
      className="ms-auto me-0 my-0 h-dvh max-h-none w-full max-w-form border-0 bg-surface p-0 text-body shadow-dialog backdrop:bg-(--backdrop)"
    >
      <div className="flex items-center justify-between gap-4 border-b border-line p-5 md:px-8">
        <h2 id="builder-edit" className="title-section">
          {problem ? '제안 수정' : '역량별 가중치 조정'}
        </h2>
        <IconButton label="닫기" onClick={onCancel}>
          <Icon icon={IconX} />
        </IconButton>
      </div>
      <div className="grid gap-5 p-5 md:p-8">
        {problem ? (
          <>
            <div>
              <h3 className="title-sub">{problem.title}</h3>
              <p className="text-cell mt-2 whitespace-pre-wrap">
                {problem.scenario}
              </p>
            </div>
            <Field label="추가 요청">
              <TextArea
                value={request}
                disabled={pending}
                maxLength={2000}
                onChange={(event) => {
                  setRequest(event.target.value);
                  setRevised(undefined);
                  setError('');
                }}
                rows={3}
              />
            </Field>
            <p className="text-caption text-muted">
              직무 정보와 인재상, 문제와 공개 자료, 수정 요청을 Raon에
              전송합니다.
            </p>
            {error && <p role="alert">{error}</p>}
            {updated && (
              <div className="rounded-panel bg-soft p-4 text-cell">
                <b>변경 미리보기</b>
                <h4 className="title-sub mt-2">{updated.title}</h4>
                <p className="mt-2">
                  {problem.estimatedMinutes}분 → {updated.estimatedMinutes}분 ·{' '}
                  {problem.deliverables[0]} → {updated.deliverables[0]}
                </p>
                <p className="mt-2 whitespace-pre-wrap">{updated.scenario}</p>
                <p className="mt-2 whitespace-pre-wrap">
                  {updated.instructions}
                </p>
                <p className="mt-2">
                  {updated.resources.map((r) => r.name).join(' · ')}
                </p>
                <p className="mt-2">{updated.requirement}</p>
              </div>
            )}
          </>
        ) : (
          <>
            <p>
              각 역량의 비중을 조절하면 나머지 배점이 비례해 바뀝니다. 문제
              전체에서 합계 100점을 유지합니다.
            </p>
            {SKILLS.map((skill) => (
              <label key={skill} className="grid gap-2">
                <span className="flex justify-between">
                  <span className="label-field">{skill}</span>
                  <span className="tabular-nums">
                    {assessment.weights[skill]}점 →{' '}
                    <b className="text-blue-hover">{weights[skill]}점</b>
                  </span>
                </span>
                <input
                  aria-label={skill}
                  type="range"
                  min={0}
                  max={100}
                  value={weights[skill]}
                  aria-valuetext={`${weights[skill]}점`}
                  onChange={(event) => move(skill, event.target.valueAsNumber)}
                  className="w-full cursor-pointer accent-blue"
                />
              </label>
            ))}
            {omitted.length > 0 && (
              <p className="text-cell text-caution-ink" role="alert">
                인재상과 연결된 역량에는 배점이 필요합니다.{' '}
                {omitted.map((item) => item.skills.join('·')).join(', ')}에 1점
                이상 배정하세요.
              </p>
            )}
            <TextButton
              className="justify-self-start"
              onClick={() => {
                setWeights(assessment.weights);
                setStart(null);
              }}
            >
              조정 전 배점으로 복원
            </TextButton>
          </>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-line p-5 md:px-8">
        <Button onClick={onCancel}>취소</Button>
        <Button
          variant="primary"
          disabled={pending || (problem ? !request.trim() : omitted.length > 0)}
          onClick={apply}
        >
          {pending
            ? '수정 중'
            : problem && !revised
              ? 'Raon에 수정 요청'
              : '변경 반영'}
        </Button>
      </div>
    </dialog>
  );
}
