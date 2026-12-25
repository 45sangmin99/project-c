'use client';

import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { SKILLS, type Skill } from '../report/skills';
import { CriterionField } from './criterion-field';
import {
  countDone,
  createPointsId,
  findUnfinishedSkill,
  getCriterionDraft,
  isCriterionDone,
  listCriteria,
} from './grading';
import { GradingEvidence } from './grading-evidence';
import { GradingFooter } from './grading-footer';
import { GradingHeader } from './grading-header';
import { GradingSkillTabs } from './grading-skill-tabs';
import { useGradingStore } from './grading-store';
import { SubmitGradingDialog } from './submit-grading-dialog';

interface BlindGradingProps {
  readonly submissionId: string;
  readonly graderLabel: string;
}

function formatTime(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** 왼쪽 기록에서 근거를 고르고 오른쪽에서 점수를 준다. AI와 다른 채점자의 점수는 받지 않는다. */
export function BlindGrading({ submissionId, graderLabel }: BlindGradingProps) {
  const { entries, dispatch } = useGradingStore();
  const index = entries.findIndex(
    ({ submission }) => submission.id === submissionId,
  );
  const entry = entries[index];
  if (!entry) {
    throw new Error(`등록되지 않은 제출물: ${submissionId}`);
  }
  const { submission, state } = entry;
  const { draft, isSubmitted } = state;

  const [skill, setSkill] = useState<Skill>(
    () => findUnfinishedSkill(submission, draft) ?? SKILLS[0],
  );
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [shouldShowEmpty, setShouldShowEmpty] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const workRef = useRef<HTMLDivElement>(null);

  const work = submission.works[skill];
  const criteria = listCriteria(submission);
  const nextId = work.criteria.find(
    (criterion) => !isCriterionDone(criterion, draft),
  )?.id;
  // 입력 중인 항목이 없으면 다음에 채울 항목의 근거를 짙게 표시한다.
  const activeId = isSubmitted ? null : (focusedId ?? nextId ?? null);

  function changeSkill(next: Skill): void {
    setSkill(next);
    setFocusedId(null);
    const top = workRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) {
      workRef.current?.scrollIntoView();
    }
  }

  function requestSubmit(): void {
    const unfinishedSkill = findUnfinishedSkill(submission, draft);
    if (!unfinishedSkill) {
      setIsConfirming(true);
      return;
    }
    const unfinished = submission.works[unfinishedSkill].criteria.find(
      (criterion) => !isCriterionDone(criterion, draft),
    );
    // 다른 역량의 입력 칸은 화면을 바꾼 뒤에야 생긴다.
    flushSync(() => {
      setShouldShowEmpty(true);
      setSkill(unfinishedSkill);
    });
    if (unfinished) {
      document.getElementById(createPointsId(unfinished.id))?.focus();
    }
  }

  return (
    <main className="flex flex-col">
      <GradingHeader
        submission={submission}
        graderLabel={graderLabel}
        submittedCount={entries.filter((item) => item.state.isSubmitted).length}
        totalCount={entries.length}
        previousId={entries[index - 1]?.submission.id}
        nextId={entries[index + 1]?.submission.id}
      />
      <GradingSkillTabs
        works={submission.works}
        draft={draft}
        value={skill}
        onChange={changeSkill}
      />
      <div
        ref={workRef}
        className="grid flex-1 scroll-mt-[54px] grid-cols-[minmax(0,calc(50%+134px))_minmax(0,1fr)] max-lg:grid-cols-1 max-lg:scroll-mt-[62px] max-md:scroll-mt-28"
      >
        <GradingEvidence
          skill={skill}
          work={work}
          draft={draft}
          activeCriterionId={activeId}
          isReadOnly={isSubmitted}
          onToggle={(criterionId, recordId) =>
            dispatch({
              type: 'toggle-record',
              submissionId,
              criterionId,
              recordId,
            })
          }
        />
        <div className="border-s border-line bg-soft max-lg:border-s-0 max-lg:border-t">
          {/* 화면보다 길어도 제출 버튼까지 볼 수 있도록 안에서 스크롤한다. */}
          <section
            key={skill}
            id="grading-form"
            aria-label={`${skill} 채점`}
            className="sticky top-[55px] max-h-[calc(100dvh-55px)] max-w-[506px] scroll-mt-[54px] overflow-y-auto py-6 ps-8 pe-10 max-lg:static max-lg:max-h-none max-lg:max-w-[620px] max-lg:px-(--page-margin) max-lg:pb-8 max-lg:scroll-mt-[62px] max-md:scroll-mt-28"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="title-part">{skill}</h2>
              <span className="text-caption">제출물 {submission.id}</span>
            </div>
            <p className="text-caption mt-0.5 mb-3">{work.focus}</p>
            {work.criteria.map((criterion, criterionIndex) => (
              <CriterionField
                key={criterion.id}
                number={criterionIndex + 1}
                criterion={criterion}
                draft={getCriterionDraft(draft, criterion.id)}
                items={work.items}
                isActive={criterion.id === activeId}
                isReadOnly={isSubmitted}
                shouldShowEmpty={shouldShowEmpty}
                onChange={(change) =>
                  dispatch({
                    type: 'change',
                    submissionId,
                    criterionId: criterion.id,
                    change,
                  })
                }
                onFocusChange={(isFocused) =>
                  setFocusedId(isFocused ? criterion.id : null)
                }
              />
            ))}
            <GradingFooter
              remainingCount={criteria.length - countDone(criteria, draft)}
              state={state}
              nextSubmissionId={
                entries.find((item) => !item.state.isSubmitted)?.submission.id
              }
              onSave={() =>
                dispatch({
                  type: 'save',
                  submissionId,
                  savedAt: formatTime(new Date()),
                })
              }
              onSubmit={requestSubmit}
            />
          </section>
        </div>
      </div>
      <SubmitGradingDialog
        submission={submission}
        draft={draft}
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
        onConfirm={() => {
          dispatch({ type: 'submit', submissionId });
          setIsConfirming(false);
        }}
      />
    </main>
  );
}
