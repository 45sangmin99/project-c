'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { AttemptStatus } from '../attempt/attempt-status';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { ActionRow } from '../ui/layout';
import type { ExamApplicant } from './exam';

const PAIR_SIZE = 2;

interface ApplicantPickerProps {
  readonly applicants: readonly ExamApplicant[];
  /** 결과가 나와 비교할 수 있는 지원자 */
  readonly comparableIds: readonly string[];
  readonly selectedIds: readonly string[];
}

/** 고른 두 사람을 주소에 담아 비교 화면을 다시 연다. */
export function ApplicantPicker({
  applicants,
  comparableIds,
  selectedIds,
}: ApplicantPickerProps) {
  const router = useRouter();
  const hintId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [draftIds, setDraftIds] = useState(selectedIds);
  const isFull = draftIds.length === PAIR_SIZE;

  function open(): void {
    setDraftIds(selectedIds);
    setIsOpen(true);
  }

  function toggle(id: string): void {
    setDraftIds(
      draftIds.includes(id)
        ? draftIds.filter((draftId) => draftId !== id)
        : [...draftIds, id],
    );
  }

  function compare(): void {
    setIsOpen(false);
    router.push(`?applicants=${draftIds.join(',')}`);
  }

  return (
    <>
      <Button onClick={open}>비교할 지원자 바꾸기</Button>
      <Dialog
        title="비교할 지원자"
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      >
        <p id={hintId}>
          시험을 마친 지원자 두 명을 고르세요. 다른 사람을 고르려면 먼저 한 명을
          해제하세요.
        </p>
        <ul
          aria-describedby={hintId}
          className="mt-4 divide-y divide-line-row border-y border-line"
        >
          {applicants.map(({ id, name, state }) => {
            const isChecked = draftIds.includes(id);
            return (
              <li key={id}>
                <label className="flex min-h-13 cursor-pointer items-center gap-3 px-1 py-2 has-disabled:cursor-default">
                  <input
                    type="checkbox"
                    className="m-0!"
                    checked={isChecked}
                    disabled={
                      !comparableIds.includes(id) || (isFull && !isChecked)
                    }
                    onChange={() => toggle(id)}
                  />
                  <span className="me-auto font-semibold text-ink">{name}</span>
                  <AttemptStatus state={state} />
                </label>
              </li>
            );
          })}
        </ul>
        <ActionRow>
          <Button onClick={() => setIsOpen(false)}>취소</Button>
          <Button variant="primary" disabled={!isFull} onClick={compare}>
            비교하기
          </Button>
        </ActionRow>
      </Dialog>
    </>
  );
}
