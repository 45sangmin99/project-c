import { useEffect, useRef, useState } from 'react';
import type { Assessment } from '@project-c/contracts';
import { Button, TextButton } from '../../ui/button';
import { TextArea } from '../../ui/fields';
import { requestProposal } from './request-proposal';

export function ProfileComparison({
  draft,
  disabled,
  onPick,
}: {
  draft: Assessment;
  disabled: boolean;
  onPick: (plan: Assessment) => void;
}) {
  const [open, setOpen] = useState(false);
  const [alternate, setAlternate] = useState('');
  const [plans, setPlans] = useState<Assessment[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function compare() {
    if (request.current || disabled) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    try {
      const results = await Promise.all(
        [draft.idealCandidate, alternate].map((idealCandidate) =>
          requestProposal({ ...draft, idealCandidate }, controller.signal),
        ),
      );
      if (!controller.signal.aborted) setPlans(results);
    } catch (e) {
      if (!controller.signal.aborted) {
        controller.abort();
        setError(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : 'Raon에서 비교안을 받지 못했습니다.',
        );
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }
  if (!open)
    return (
      <TextButton className="justify-self-start" onClick={() => setOpen(true)}>
        다른 인재상과 비교
      </TextButton>
    );
  const valid =
    !!draft.jobRole.trim() &&
    !!draft.idealCandidate.trim() &&
    !!alternate.trim();
  return (
    <section className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="label-field">비교할 인재상</h3>
        <TextButton
          onClick={() => {
            request.current?.abort();
            request.current = null;
            setPending(false);
            setOpen(false);
          }}
        >
          비교 닫기
        </TextButton>
      </div>
      <TextArea
        rows={3}
        aria-label="비교할 인재상"
        maxLength={2000}
        value={alternate}
        disabled={pending || disabled}
        onChange={(e) => {
          setAlternate(e.target.value);
          setPlans([]);
          setError('');
        }}
      />
      <p className="text-caption text-muted">
        비교를 요청하면 직무 정보와 두 인재상을 Raon에 전송합니다.
      </p>
      <Button
        disabled={pending || !valid || disabled}
        onClick={() => void compare()}
      >
        {pending ? '비교안 생성 중' : 'Raon으로 비교안 생성'}
      </Button>
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {plans.map((plan, i) => {
          const problem = plan.problems[0];
          return (
            <article
              key={i}
              className="flex min-w-0 flex-col gap-3 rounded-panel border border-line p-4 text-cell"
            >
              <b className="text-blue-hover">
                {i ? 'B · 비교안' : 'A · 입력안'}
              </b>
              <h4 className="font-bold">{problem.title}</h4>
              <p>{problem.scenario}</p>
              <div>
                <b>채점 기준</b>
                <p>
                  {
                    problem.criteria.find((c) => c.skill === '결과물')
                      ?.description
                  }
                </p>
              </div>
              <div className="mt-auto grid gap-2">
                {plan.focusSkills.map((skill) => (
                  <div
                    key={skill}
                    className="flex justify-between rounded-control bg-soft px-3 py-2"
                  >
                    <span>{skill}</span>
                    <b>{plan.weights[skill]}점</b>
                  </div>
                ))}
              </div>
              <Button
                disabled={pending || disabled}
                onClick={() => onPick(plan)}
              >
                {i ? 'B' : 'A'}안으로 진행
              </Button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
