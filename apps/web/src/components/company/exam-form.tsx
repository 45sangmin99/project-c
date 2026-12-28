'use client';

import { IconAlertCircle, IconCpu } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TOOL_NAMES, type AgentTool } from '../attempt/tool-picker';
import type { CatalogEntry } from '@/lib/practice-catalog';
import { Button, TextButton } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Select, TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import { ActionRow, BackLink, MetaLine } from '../ui/layout';
import { Toast, type ToastMessage } from '../ui/toast';
import { ApplicantFields } from './applicant-fields';
import type { CompanyExam } from './exam';
import { formatPeriod } from './exam-dates';
import {
  createExamValues,
  FIELD_NAMES,
  findExamIssues,
  type ExamDraft,
  type ExamField,
  type ExamValues,
  type ModelOptions,
} from './exam-draft';
import { addExam, createExamId, saveDraft } from './exam-session';
import { FieldError } from './field-error';
import { InvitePreview } from './invite-preview';
import { PeriodPicker } from './period-picker';
import { ProblemPicker } from './problem-picker';
import { WeightSliders } from './weight-sliders';

const MAX_NAME_LENGTH = 60;
const TOOLS: readonly AgentTool[] = ['claude-code', 'codex'];
const FIELDS: readonly ExamField[] = [
  'name',
  'problem',
  'period',
  'applicants',
];

/** 빠진 항목을 알릴 때 초점을 옮길 요소 */
const FIELD_IDS: Readonly<Record<ExamField, string>> = {
  name: 'exam-name',
  problem: 'exam-problem',
  period: 'exam-period',
  applicants: 'exam-applicants',
};

function focusField(field: ExamField): void {
  document.getElementById(FIELD_IDS[field])?.focus();
}

export interface ExamFormProps {
  /** 이어서 만들 초안. 새로 만들 때는 넣지 않는다. */
  readonly draft?: ExamDraft;
  readonly problems: readonly CatalogEntry[];
  readonly modelOptions: ModelOptions;
  readonly userName: string;
  /** YYYY-MM-DD */
  readonly today: string;
  /** 이 서버에서 시험을 감독할 수 있는지. 없으면 감독 설정을 보여 주지 않는다. */
  readonly canProctor: boolean;
}

export function ExamForm({
  draft,
  problems,
  modelOptions,
  userName,
  today,
  canProctor,
}: ExamFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<ExamValues>(
    () => draft?.values ?? createExamValues(modelOptions),
  );
  /** 새로 만드는 시험은 처음 저장할 때 id가 생긴다. */
  const [examId, setExamId] = useState(draft?.id ?? null);
  const [hasTriedCreate, setHasTriedCreate] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const { name, startsOn, endsOn, applicantNames } = values;
  const problem = problems.find(({ id }) => id === values.problemId) ?? null;
  const issues = findExamIssues(values, today);
  const visibleIssues = hasTriedCreate ? issues : {};
  const issueFields = FIELDS.filter((field) => visibleIssues[field]);

  function change(changes: Partial<ExamValues>): void {
    setValues({ ...values, ...changes });
  }

  function save(): void {
    const id = examId ?? createExamId();
    saveDraft({ id, values, savedOn: today, savedBy: userName });
    setExamId(id);
    setToast({
      text: '임시 저장했어요. 시험 목록에서 이어서 만들 수 있어요.',
      tone: 'success',
    });
  }

  function requestCreate(): void {
    setHasTriedCreate(true);
    const firstField = FIELDS.find((field) => issues[field]);
    if (firstField) {
      focusField(firstField);
    } else {
      setIsConfirming(true);
    }
  }

  // 시험 API가 생기면 여기서 보내고 응시 링크를 받는다.
  function create(): void {
    if (!problem) {
      throw new Error('문제를 고르지 않은 시험은 만들 수 없습니다.');
    }
    const id = examId ?? createExamId();
    const exam: CompanyExam = {
      id,
      name: name.trim(),
      state: 'open',
      problemId: problem.id,
      problemTitle: problem.title,
      timeLimitMinutes: problem.timeLimitMinutes,
      startsOn,
      endsOn,
      weights: values.weights,
      isProctored: canProctor && values.isProctored,
      applicants: applicantNames.map((applicantName, index) => ({
        id: `${index + 1}`,
        name: applicantName,
        inviteToken: null,
        state: 'not-started',
        finishedOn: null,
        usedMinutes: null,
      })),
    };
    addExam(
      exam,
      `시험을 만들고 응시 링크 ${applicantNames.length}개를 발급했어요.`,
    );
    router.push('/company/exams');
  }

  return (
    <>
      <BackLink href="/company/exams">시험 목록</BackLink>
      <h1 className="title-page mt-2 mb-[22px]">기업 시험 만들기</h1>
      <div className="max-w-[620px]">
        <label
          htmlFor={FIELD_IDS.name}
          className="label-field mb-[7px] block text-ink"
        >
          시험 이름
        </label>
        <TextInput
          id={FIELD_IDS.name}
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          placeholder="예: 백엔드 개발자 1차 시험"
          aria-invalid={visibleIssues.name !== undefined}
          aria-describedby={`${FIELD_IDS.name}-error`}
          className="text-[1.125rem]! font-semibold!"
          onChange={(event) => change({ name: event.target.value })}
        />
        <FieldError id={`${FIELD_IDS.name}-error`}>
          {visibleIssues.name}
        </FieldError>
      </div>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)_372px] gap-x-14 gap-y-10 max-lg:grid-cols-1">
        <div>
          <ProblemPicker
            id={FIELD_IDS.problem}
            problems={problems}
            value={values.problemId}
            error={visibleIssues.problem}
            onChange={(problemId) => change({ problemId })}
          />
          <section aria-labelledby="exam-models" className="mt-[34px]">
            <h2 id="exam-models" className="title-studio">
              AI 도구의 모델
            </h2>
            <p className="text-chat mt-1.5 mb-2 text-muted">
              요금제와 관계없이 모두가 쓸 수 있는 모델만 고를 수 있습니다. 응시
              중에는 바꿀 수 없습니다.
            </p>
            {TOOLS.map((tool) => (
              <label
                key={tool}
                className="grid grid-cols-[130px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-1.5 py-2.5 max-md:grid-cols-1"
              >
                <span className="label-field flex items-center gap-2 text-ink">
                  <Icon icon={IconCpu} className="text-muted" />
                  {TOOL_NAMES[tool]}
                </span>
                <Select
                  value={values.models[tool]}
                  onChange={(event) =>
                    change({
                      models: { ...values.models, [tool]: event.target.value },
                    })
                  }
                >
                  {modelOptions[tool].map((model) => (
                    <option key={model}>{model}</option>
                  ))}
                </Select>
              </label>
            ))}
          </section>
        </div>
        <PeriodPicker
          id={FIELD_IDS.period}
          startsOn={startsOn}
          endsOn={endsOn}
          today={today}
          timeLimitMinutes={problem?.timeLimitMinutes ?? null}
          hasFollowUp={problem?.hasFollowUp ?? false}
          error={visibleIssues.period}
          onChange={change}
        />
      </div>

      <div className="mt-15">
        <WeightSliders
          weights={values.weights}
          onChange={(weights) => change({ weights })}
        />
      </div>

      {canProctor && (
        <section aria-labelledby="exam-proctoring" className="mt-15">
          <h2 id="exam-proctoring" className="title-studio">
            시험 감독
          </h2>
          <label className="mt-3 flex max-w-[620px] cursor-pointer items-start gap-[13px]">
            <input
              type="checkbox"
              className="mt-0.5! size-5!"
              checked={values.isProctored}
              onChange={(event) =>
                change({ isProctored: event.target.checked })
              }
            />
            <span>
              <span className="label-field block text-ink">
                지원자의 화면, 웹캠, 휴대폰으로 찍은 옆모습을 녹화합니다
              </span>
              <span className="text-chat mt-0.5 block text-muted">
                영상은 지원자별 결과에서 볼 수 있고 점수에는 넣지 않습니다.
                지원자는 웹캠과 마이크가 있는 컴퓨터와 휴대폰이 있어야 응시할 수
                있습니다.
              </span>
            </span>
          </label>
        </section>
      )}

      <div className="mt-15 grid grid-cols-2 gap-x-14 gap-y-11 max-lg:grid-cols-1">
        <ApplicantFields
          id={FIELD_IDS.applicants}
          names={applicantNames}
          endsOn={endsOn}
          error={visibleIssues.applicants}
          onChange={(names) => change({ applicantNames: names })}
        />
        <InvitePreview
          name={name}
          startsOn={startsOn}
          endsOn={endsOn}
          timeLimitMinutes={problem?.timeLimitMinutes ?? null}
          hasFollowUp={problem?.hasFollowUp ?? false}
        />
      </div>

      <div className="mt-13 border-t border-ink pt-[22px]">
        {issueFields.length > 0 && (
          <div className="mb-[22px] flex items-start gap-2.5 rounded-control bg-caution-bg px-[15px] py-[13px] text-caution-ink">
            <Icon icon={IconAlertCircle} className="mt-0.5" />
            <div>
              <p className="font-semibold">
                시험을 만들기 전에 확인할 항목이 {issueFields.length}개
                있습니다.
              </p>
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {issueFields.map((field) => (
                  <li key={field}>
                    <TextButton onClick={() => focusField(field)}>
                      {FIELD_NAMES[field]}
                    </TextButton>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <MetaLine>
            <span>{problem ? '문제 1개' : '문제를 고르지 않음'}</span>
            <span>
              {startsOn && endsOn
                ? formatPeriod(startsOn, endsOn)
                : '응시 기간을 정하지 않음'}
            </span>
            <span>지원자 {applicantNames.length}명</span>
          </MetaLine>
          <div className="flex flex-wrap gap-[9px]">
            <Button size="large" onClick={save}>
              임시 저장
            </Button>
            <Button size="large" variant="primary" onClick={requestCreate}>
              {applicantNames.length > 0
                ? `시험 만들고 링크 ${applicantNames.length}개 발급`
                : '시험 만들기'}
            </Button>
          </div>
        </div>
      </div>

      <Dialog
        title="시험을 만들까요?"
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
      >
        <p>
          “{name.trim()}”의 응시 링크를 {applicantNames.length}개 발급합니다.
          만든 뒤에는 문제, 응시 기간, 모델, 평가 비중을 이 화면에서 바꿀 수
          없습니다.
        </p>
        <p className="mt-2.5">
          Sphinx는 지원자에게 메일을 보내지 않습니다. 시험 목록에서 링크를
          복사해 직접 전해 주세요.
        </p>
        <ActionRow>
          <Button onClick={() => setIsConfirming(false)}>더 고치기</Button>
          <Button variant="primary" onClick={create}>
            시험 만들기
          </Button>
        </ActionRow>
      </Dialog>
      <Toast message={toast} onHide={() => setToast(null)} />
    </>
  );
}
