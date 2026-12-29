'use client';

import {
  publishedAssessmentSchema,
  type Assessment,
} from '@project-c/contracts';
import {
  IconArrowRight,
  IconCheck,
  IconCircle,
  IconClock,
  IconDeviceFloppy,
  IconSparkles,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { Button, TextButton } from '../../ui/button';
import { Field, TextArea, TextInput } from '../../ui/fields';
import { Icon } from '../../ui/icon';
import { Note } from '../../ui/layout';
import { localDay } from '../assessment/examples';
import { DEFAULT_TOOLS } from '../assessment/exam-tools';
import { prepareDraft } from './local-planner';
import {
  applicantNames,
  checkPlan,
  estimateMinutes,
  parseApplicants,
  type Step,
} from './plan-validation';
import { ExamEnvironment, EnvironmentSummary } from './exam-environment';
import { ProblemReview } from './problem-review';
import { ProfileComparison } from './profile-comparison';
import { ProposalOptions } from './proposal-options';
import { requestProposal } from './request-proposal';
import { useLeaveWarning } from './use-leave-warning';

interface AssessmentBuilderProps {
  /** 채용 공고의 평가인지. 발행한 뒤 공고의 지원자를 골라 초대하므로 지금 지원자를 적지 않아도 된다. */
  readonly hasOpening?: boolean;
  readonly linkMode?: boolean;
  readonly initial: Assessment;
  readonly online: boolean;
  readonly canProctor: boolean;
  readonly busy: boolean;
  readonly onSave: (assessment: Assessment) => void;
}

const STEPS = [
  { step: 1, label: '직무·인재상', next: '제안 받기' },
  { step: 2, label: '제안 검토', next: '문제와 채점 기준 검토' },
  { step: 3, label: '문제·배점', next: '설정으로' },
  { step: 4, label: '응시 환경', next: '초대 설정으로' },
  { step: 5, label: '초대·발행', next: '평가 발행' },
] as const;

/** 단계만 옮겨 본 것은 고친 것으로 보지 않는다. */
function hasChanged(opened: Assessment, current: Assessment): boolean {
  return (
    JSON.stringify({ ...opened, step: null }) !==
    JSON.stringify({ ...current, step: null })
  );
}

export function AssessmentBuilder({
  linkMode = false,
  hasOpening = false,
  initial,
  onSave,
  online,
  canProctor,
  busy,
}: AssessmentBuilderProps) {
  const [opened] = useState<Assessment>(() => {
    const draft = prepareDraft(initial);
    // 담당자가 켜거나 끈 적이 없으면 켜 둔다. 녹화할 수 없는 서버에서는 끈 것으로 저장하지 않고 그대로 둔다.
    return draft.isProctored === undefined && online && canProctor
      ? { ...draft, isProctored: true }
      : draft;
  });
  const [assessment, setAssessment] = useState(opened);
  const [regenerate, setRegenerate] = useState(false);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const [error, setError] = useState('');
  const openedNames = initial.applicants.map((item) => item.name).join('\n');
  const [names, setNames] = useState(openedNames);
  const openedDuration = String(initial.timeLimitMinutes);
  const [duration, setDuration] = useState(openedDuration);
  useLeaveWarning(
    !linkMode &&
      (hasChanged(opened, assessment) ||
        names !== openedNames ||
        duration !== openedDuration),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const { step, jobRole, idealCandidate, title, problems } = assessment;
  const useModel = step === 1 && (!problems.length || regenerate);
  const checks = checkPlan(assessment);
  const passed = checks.filter((check) => check.passed).length;
  const next = STEPS.at(step);
  const previous = STEPS[step - 2];
  const today = localDay(new Date());
  const hasModel = problems.some((problem) => problem.source === 'model');

  async function askModel(): Promise<void> {
    if (request.current || !useModel) {
      return;
    }
    if (!jobRole.trim() || !idealCandidate.trim()) {
      setError('채용 직무와 인재상을 입력해 주세요.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    try {
      const plan = await requestProposal(assessment, controller.signal);
      if (!controller.signal.aborted) {
        setAssessment(plan);
        setDuration(String(plan.timeLimitMinutes));
        setRegenerate(false);
        heading.current?.focus();
        heading.current?.scrollIntoView({ block: 'start' });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(
          error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : 'Raon에 연결할 수 없습니다. 연결을 확인한 뒤 다시 요청하세요.',
        );
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  function update(change: Partial<Assessment>): void {
    setError('');
    if (
      change.timeLimitMinutes != null &&
      change.timeLimitMinutes !== assessment.timeLimitMinutes
    )
      setDuration(String(change.timeLimitMinutes));
    setAssessment({ ...assessment, ...change });
  }

  function changeBrief(change: Partial<Assessment>): void {
    update({
      ...change,
      title: title === `${jobRole.trim()} 직무 평가` ? '' : title,
      expectations: [],
      focusSkills: [],
      problems: [],
      unselectedProblems: undefined,
    });
  }

  function environmentError(): string {
    if (!title.trim()) {
      return '평가 이름을 입력해 주세요.';
    }
    if (!assessment.deadline || assessment.deadline < today) {
      return '오늘 이후의 응시 마감일을 선택해 주세요.';
    }
    if (
      !Number.isSafeInteger(Number(duration)) ||
      Number(duration) < 1 ||
      Number(duration) > 1440
    ) {
      return '제한 시간은 1분부터 1,440분까지 입력해 주세요.';
    }
    if (assessment.isProctored && (!canProctor || !online)) {
      return '이 환경에서 감독을 사용할 수 없습니다. 시험 감독을 해제해 주세요.';
    }
    return '';
  }

  function goTo(target: Step): void {
    if (pending || target > step + 1) {
      return;
    }
    const issue = target === 5 && environmentError();
    if (issue) {
      setError(issue);
      return;
    }
    if (linkMode && target === 5) {
      const failed = checks.find((c) => !c.passed && c.step < 4);
      if (failed) {
        setError(failed.label + ' 항목을 확인해 주세요.');
        return;
      }
      onSave({
        ...assessment,
        title: title.trim(),
        timeLimitMinutes: Number(duration),
      });
      return;
    }
    if (target === 2 && step === 1 && useModel) {
      if (!jobRole.trim() || !idealCandidate.trim()) {
        setError('채용 직무와 인재상을 입력해 주세요.');
        return;
      }
      setError('');
      void askModel();
      return;
    } else {
      update({ step: target });
    }
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }

  function save(status: 'open' | 'draft'): void {
    if (
      !Number.isSafeInteger(Number(duration)) ||
      Number(duration) < 1 ||
      Number(duration) > 1440
    ) {
      setError('제한 시간은 1분부터 1,440분까지 입력해 주세요.');
      return;
    }
    const applicants = parseApplicants(names, assessment.applicants);
    const tools = assessment.tools ?? DEFAULT_TOOLS;
    const value: Assessment = {
      ...assessment,
      tools: {
        ...tools,
        'claude-code': tools['claude-code']?.trim() || null,
        codex: tools.codex?.trim() || null,
      },
      applicants,
      status,
      updatedAt: new Date().toISOString(),
    };
    if (status === 'open') {
      delete value.unselectedProblems;
      const issueWithEnvironment = environmentError();
      if (issueWithEnvironment) {
        setError(issueWithEnvironment);
        return;
      }
      if (!applicants.length && !hasOpening) {
        setError('지원자 이름이나 이메일을 한 명 이상 입력해 주세요.');
        return;
      }
      const issue = checks.find((check) => !check.passed && check.step !== 4);
      if (issue) {
        setError(`${issue.label} 항목을 확인해 주세요.`);
        return;
      }
      const result = publishedAssessmentSchema.safeParse(value);
      if (!result.success) {
        setError(
          '평가 정보에 빠진 값이 있습니다. 인재상과 문제별 배점을 확인해 주세요.',
        );
        return;
      }
      onSave(result.data);
    } else {
      onSave(value);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
        <h1
          ref={heading}
          tabIndex={-1}
          className="title-page scroll-mt-6 focus:outline-none"
        >
          {step === 1 ? '채용 평가 만들기' : title || '채용 평가 만들기'}
        </h1>
        {!linkMode && (
          <Button disabled={pending || busy} onClick={() => save('draft')}>
            <Icon icon={IconDeviceFloppy} />
            초안 저장
          </Button>
        )}
      </div>
      <nav
        aria-label="평가 설계 단계"
        className="my-6 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:justify-center md:gap-2 lg:gap-5"
      >
        {STEPS.filter((item) => !linkMode || item.step < 5).map((item) => (
          <button
            key={item.step}
            type="button"
            disabled={pending || item.step > step + 1}
            aria-current={item.step === step ? 'step' : undefined}
            onClick={() => goTo(item.step)}
            className="label-button flex min-h-control items-center gap-2 rounded-control px-3 text-muted enabled:hover:bg-soft aria-[current=step]:bg-blue-bg aria-[current=step]:text-blue-hover"
          >
            <span
              className={
                item.step <= step
                  ? 'grid size-6 place-items-center rounded-round bg-blue text-on-fill'
                  : 'grid size-6 place-items-center rounded-round bg-track text-body'
              }
            >
              {item.step < step ? (
                <Icon icon={IconCheck} size={16} />
              ) : (
                item.step
              )}
            </span>
            {item.label}
          </button>
        ))}
      </nav>
      <div className="grid items-start gap-gap lg:grid-cols-[var(--side)_minmax(0,1fr)]">
        <aside className="order-last min-w-0 rounded-panel border border-line bg-soft p-5 lg:sticky lg:top-6 lg:order-first">
          <div className="flex items-center justify-between gap-2">
            <h2 className="title-sub">평가 요약</h2>
            <span className="text-caption flex items-center gap-1 text-muted">
              <Icon icon={IconClock} size={16} />
              제한 {assessment.timeLimitMinutes}분
            </span>
          </div>
          <p className="text-cell mt-3 font-semibold text-ink">
            {jobRole || '직무 입력 전'}
          </p>
          {problems.length > 0 ? (
            <div className="mt-2 grid gap-2 text-cell">
              <p className="text-blue-hover">
                {assessment.focusSkills.join(' · ')}
              </p>
              <p>
                문제 {problems.length}개 · 자료{' '}
                {problems.reduce(
                  (count, item) => count + item.resources.length,
                  0,
                )}
                개 · 예상 {estimateMinutes(assessment)}분
              </p>
              {step >= 4 && (
                <p>
                  시험 감독 ·{' '}
                  {assessment.isProctored ? '녹화 사용' : '사용 안 함'}
                </p>
              )}
              {problems.map((item) => (
                <p key={item.id} className="text-caption text-muted">
                  {item.source === 'model' && 'Raon 생성 · '}
                  {item.title}
                </p>
              ))}
              {(['quality', 'functional'] as const).map((gate) => (
                <div className="flex justify-between gap-3" key={gate}>
                  <span>
                    {gate === 'quality' ? 'Quality' : 'Functional'} Gate
                  </span>
                  <strong>
                    {problems
                      .flatMap((item) => item.criteria)
                      .reduce(
                        (sum, item) =>
                          sum + (item.gate === gate ? item.maxPoints : 0),
                        0,
                      )}
                    점
                  </strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-cell mt-2 text-muted">
              제안을 받으면 중점 역량과 배점이 표시됩니다.
            </p>
          )}
          <div className="mt-5 border-t border-line pt-5">
            <div className="label-field mb-2 flex justify-between gap-2">
              <span>설계 점검</span>
              <span>
                {passed} / {checks.length}
              </span>
            </div>
            <progress
              aria-label="설계 점검"
              value={passed}
              max={checks.length}
            />
            <div className="mt-3 grid">
              {checks.map((check) => (
                <button
                  type="button"
                  className="text-caption flex min-h-control-sm items-center gap-2 text-start enabled:hover:text-blue-hover"
                  key={check.label}
                  disabled={pending || check.step > step + 1}
                  onClick={() => goTo(check.step)}
                >
                  <Icon
                    icon={check.passed ? IconCheck : IconCircle}
                    size={16}
                    className={check.passed ? 'text-pass-ink' : 'text-muted'}
                  />
                  <span className="sr-only">
                    {check.passed ? '완료' : '확인 필요'}
                  </span>
                  {check.label}
                </button>
              ))}
            </div>
          </div>
        </aside>
        <section className="min-w-0 rounded-panel border border-line p-4 md:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 className="title-section">
              {
                [
                  '우리 회사가 찾는 사람',
                  'Agent 제안 검토',
                  '문제와 채점 기준',
                  '응시 환경',
                  '지원자 초대 및 발행',
                ][step - 1]
              }
            </h2>
            {(useModel || hasModel) && (
              <span className="text-caption flex items-center gap-1 text-muted">
                <Icon icon={IconSparkles} size={16} />
                {useModel ? 'Raon 1 Mini' : 'Raon 생성 과제'}
              </span>
            )}
          </div>
          {step === 1 && (
            <div className="grid gap-5">
              <p className="text-cell">
                채용 직무와 인재상을 입력하면 실무 과제와 평가할 역량을
                제안합니다.
              </p>
              <Field label="채용 직무">
                <TextInput
                  value={jobRole}
                  disabled={pending || busy}
                  maxLength={100}
                  placeholder="채용 직무"
                  onChange={(event) =>
                    changeBrief({ jobRole: event.target.value })
                  }
                />
              </Field>
              {assessment.jobDescription !== undefined && (
                <Field label="직무 설명">
                  <TextArea
                    rows={5}
                    maxLength={5000}
                    disabled={pending || busy}
                    value={assessment.jobDescription}
                    onChange={(event) =>
                      changeBrief({ jobDescription: event.target.value })
                    }
                  />
                </Field>
              )}
              <Field label="인재상">
                <TextArea
                  rows={4}
                  disabled={pending || busy}
                  maxLength={2000}
                  value={idealCandidate}
                  placeholder="업무에서 확인하고 싶은 역량과 행동"
                  onChange={(event) =>
                    changeBrief({ idealCandidate: event.target.value })
                  }
                />
              </Field>
              {linkMode && problems.length === 0 && (
                <ProfileComparison
                  key={JSON.stringify([
                    assessment.jobRole,
                    assessment.jobDescription,
                    assessment.idealCandidate,
                  ])}
                  draft={assessment}
                  disabled={pending || busy}
                  onPick={(plan) => {
                    setAssessment(plan);
                    setDuration(String(plan.timeLimitMinutes));
                    setError('');
                    heading.current?.scrollIntoView({ block: 'start' });
                  }}
                />
              )}
              <div className="grid gap-2">
                {problems.length > 0 && (
                  <label className="label-field flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={regenerate}
                      disabled={pending || busy}
                      aria-describedby="model-notice"
                      onChange={(event) => {
                        setRegenerate(event.target.checked);
                        setError('');
                      }}
                    />
                    Raon으로 다시 생성
                  </label>
                )}
                {useModel && (
                  <p className="text-caption text-muted" id="model-notice">
                    문제를 생성하면{' '}
                    {assessment.jobDescription !== undefined
                      ? '채용 직무, 직무 설명, 인재상'
                      : '채용 직무와 인재상'}
                    을 Raon에 전송합니다. 개인 정보나 회사 기밀을 입력하지
                    마세요.
                  </p>
                )}
                {useModel && problems.length > 0 && (
                  <p className="text-cell text-caution-ink">
                    요청이 성공하면 기존 과제와 배점이 새 제안으로 바뀝니다.
                  </p>
                )}
                {pending && (
                  <div className="flex items-center justify-between gap-3">
                    <span role="status">
                      새 과제와 평가 기준을 만들고 있습니다.
                    </span>
                    <TextButton
                      onClick={() => {
                        request.current?.abort();
                        request.current = null;
                        setPending(false);
                      }}
                    >
                      요청 취소
                    </TextButton>
                  </div>
                )}
              </div>
              {problems.length > 0 && (
                <Note>
                  직무나 인재상을 바꾸면 기존 문제와 배점을 초기화하고 다시
                  제안합니다.
                </Note>
              )}
            </div>
          )}
          {step === 2 && (
            <ProposalOptions assessment={assessment} onChange={update} />
          )}
          {step === 3 && (
            <ProblemReview assessment={assessment} onChange={update} />
          )}
          {step === 4 && (
            <div className="grid gap-5">
              <Field label="평가 이름">
                <TextInput
                  value={title}
                  onChange={(event) => update({ title: event.target.value })}
                />
              </Field>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="제한 시간 (분)">
                  <TextInput
                    type="number"
                    min={1}
                    max={1440}
                    value={duration}
                    onChange={(event) => {
                      setDuration(event.target.value);
                      const minutes = event.target.valueAsNumber;
                      update(
                        Number.isSafeInteger(minutes) && minutes > 0
                          ? { timeLimitMinutes: minutes }
                          : {},
                      );
                    }}
                  />
                </Field>
                <Field label="응시 마감일">
                  <TextInput
                    type="date"
                    min={today}
                    value={assessment.deadline}
                    onChange={(event) =>
                      update({ deadline: event.target.value })
                    }
                  />
                </Field>
              </div>
              {estimateMinutes(assessment) > assessment.timeLimitMinutes && (
                <Note>
                  선택한 문제의 예상 소요 시간은 {estimateMinutes(assessment)}
                  분입니다. 제한 시간이 더 짧으니 발행 전에 검토해 주세요.
                </Note>
              )}
              <ExamEnvironment
                assessment={assessment}
                onChange={update}
                online={online}
                canProctor={canProctor}
              />
            </div>
          )}
          {step === 5 && (
            <div className="grid gap-5">
              <EnvironmentSummary assessment={assessment} />
              <Field
                label={
                  hasOpening
                    ? '공고에 없는 지원자 (선택)'
                    : '지원자 이름 또는 이메일'
                }
              >
                <TextArea
                  rows={3}
                  value={names}
                  onChange={(event) => {
                    setNames(event.target.value);
                    setError('');
                  }}
                  placeholder="한 줄에 한 명씩 입력하거나 쉼표로 구분하세요."
                />
              </Field>
              <p className="text-caption text-muted">
                같은 항목은 한 번만 등록합니다. 동명이인은 이메일로 구분하세요.
              </p>
              <Note>
                {hasOpening
                  ? '공고의 지원자는 여기에 적지 마세요. 발행한 뒤 채용 관리에서 골라 응시 링크를 만듭니다.'
                  : online
                    ? '발행하면 지원자별 응시 링크가 생성됩니다. 평가 목록에서 링크를 복사해 전달하세요.'
                    : '이 브라우저에서만 모의 응시할 수 있습니다.'}{' '}
                이메일은 발송되지 않습니다. 응시 중 AI 대화, 자료 열람, 작업
                내역과 제출 답변을 기록합니다.
              </Note>
              <p className="text-cell">
                발행하면 문제와 자료, 배점, 필수 조건을 이 버전으로 고정합니다.{' '}
                {hasOpening
                  ? '모든 지원자가 같은 기준으로 평가받습니다.'
                  : `지원자 ${applicantNames(names).length}명이 같은 기준으로 평가받습니다.`}
              </p>
            </div>
          )}
          {error && (
            <p
              role="alert"
              className="text-cell mt-5 rounded-control bg-caution-bg p-3 text-caution-ink"
            >
              {error}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line pt-5">
            {previous && (
              <Button onClick={() => goTo(previous.step)}>이전</Button>
            )}
            <Button
              variant="primary"
              disabled={pending || busy}
              onClick={() => {
                if (useModel) {
                  void askModel();
                } else if (next) {
                  goTo(next.step);
                } else {
                  save('open');
                }
              }}
            >
              {useModel
                ? pending
                  ? '요청 중'
                  : 'Raon으로 문제 생성'
                : step === 1 && problems.length > 0
                  ? '기존 제안 검토'
                  : linkMode && step === 4
                    ? '평가 연결하기'
                    : STEPS[step - 1].next}
              <Icon icon={IconArrowRight} size={16} />
            </Button>
          </div>
        </section>
      </div>
    </>
  );
}
