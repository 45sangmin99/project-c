'use client';

import { deskItemSchema } from '@project-c/contracts';
import { useState } from 'react';
import { Button } from '../../ui/button';
import { confirmDeskCleared } from '../identity/photo-api';
import { PHONE_LABELS } from '../phone/phone-labels';
import { StepHeading } from '../phone/step-heading';
import { CLEAR_LABELS } from './desk-labels';

interface DeskClearProps {
  readonly sessionId: string;
  /** 신분증을 꺼냈으면 책상과 함께 치웠는지 묻는다. */
  readonly isIdCardOut: boolean;
  readonly onIdCardPutAway: () => void;
  readonly onCleared: () => Promise<void>;
}

/** 치울 물건을 보여 주고 한 번에 확인받는다. */
export function DeskClear({
  sessionId,
  isIdCardOut,
  onIdCardPutAway,
  onCleared,
}: DeskClearProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const labels = deskItemSchema.options.map((item) => CLEAR_LABELS[item]);

  async function confirm(): Promise<void> {
    setIsSaving(true);
    setMessage(null);
    try {
      await confirmDeskCleared(sessionId);
      onIdCardPutAway();
      await onCleared();
    } catch (error) {
      reportError(error);
      setMessage('저장하지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.');
    }
    setIsSaving(false);
  }

  return (
    <>
      <StepHeading step="desk">책상을 치워 주세요</StepHeading>
      <p className="mt-1 leading-[1.7]">
        손이 닿지 않는 곳에 모두 치우고, 방에는 혼자 있어야 합니다.
      </p>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 border-y border-line py-1.5 font-semibold text-ink">
        {(isIdCardOut ? ['방금 찍은 신분증', ...labels] : labels).map(
          (label) => (
            <li key={label} className="py-1.5">
              {label}
            </li>
          ),
        )}
      </ul>
      <p role="alert" className="text-chat mt-3 text-red-ink empty:hidden">
        {message}
      </p>
      <Button
        variant="primary"
        size="large"
        className="mt-5 w-full"
        disabled={isSaving}
        onClick={() => {
          confirm().catch(reportError);
        }}
      >
        {PHONE_LABELS.confirmDeskCleared}
      </Button>
    </>
  );
}
