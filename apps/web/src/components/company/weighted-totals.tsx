'use client';

import { useState } from 'react';
import type { SkillWeights } from '../report/skills';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { ActionRow } from '../ui/layout';
import { Toast, type ToastMessage } from '../ui/toast';
import { ApplicantCompare, type ApplicantScores } from './applicant-compare';
import { WeightSliders } from './weight-sliders';

interface WeightedTotalsProps {
  readonly applicants: readonly ApplicantScores[];
  readonly initialWeights: SkillWeights;
}

export function WeightedTotals({
  applicants,
  initialWeights,
}: WeightedTotalsProps) {
  const [weights, setWeights] = useState(initialWeights);
  /** 창에서 고치고 있는 비중. 창을 닫으면 null이다. */
  const [draft, setDraft] = useState<SkillWeights | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // 시험 수정 API가 생기면 여기서 부른다. 지금은 새로고침하면 시험의 비중으로 돌아온다.
  function applyDraft(): void {
    if (draft) {
      setWeights(draft);
      setToast({ text: '바꾼 비중으로 총점을 계산했어요.', tone: 'success' });
    }
    setDraft(null);
  }

  return (
    <section aria-labelledby="total-title" className="mt-13">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <div>
          <h2 id="total-title" className="title-studio">
            비중을 넣은 총점
          </h2>
          <p className="text-cell mt-[3px] text-muted">
            칸의 너비가 비중, 칠한 만큼이 점수입니다. 비중을 바꾸면 총점만 다시
            계산합니다.
          </p>
        </div>
        <Button onClick={() => setDraft(weights)}>비중 바꾸기</Button>
      </div>
      <ApplicantCompare applicants={applicants} weights={weights} />
      <Dialog
        title="비중 바꾸기"
        isOpen={draft !== null}
        onClose={() => setDraft(null)}
      >
        {draft && <WeightSliders weights={draft} onChange={setDraft} />}
        <ActionRow>
          <Button onClick={() => setDraft(null)}>취소</Button>
          <Button variant="primary" onClick={applyDraft}>
            총점 다시 계산하기
          </Button>
        </ActionRow>
      </Dialog>
      <Toast message={toast} onHide={() => setToast(null)} />
    </section>
  );
}
