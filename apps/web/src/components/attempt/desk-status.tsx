'use client';

import type { ProctoringPhotos } from '@project-c/contracts';
import { Button } from '../ui/button';
import { describeNextStep } from './desk-guide';

interface DeskStatusProps {
  readonly found: ProctoringPhotos | null;
  /** 주변 영상까지 찍어야 마친 것이다. */
  readonly isDone: boolean;
  /** 연습에서는 건너뛸 수 있고, 사진이 휴대폰에만 있다. */
  readonly isPractice: boolean;
  readonly isSkipped: boolean;
  readonly onSkipChange: (isSkipped: boolean) => void;
}

/** 책상은 휴대폰에서 확인하고 찍는다. 컴퓨터에는 어디까지 했는지와 다음 할 일을 보여 준다. */
export function DeskStatus({
  found,
  isDone,
  isPractice,
  isSkipped,
  onSkipChange,
}: DeskStatusProps) {
  if (isDone) {
    return (
      <p className="text-chat mt-[3px]">
        책상을 찍었어요. 다시 찍으려면 휴대폰 화면에서 눌러 주세요.
      </p>
    );
  }
  if (isSkipped) {
    return (
      <div className="mt-[3px] flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-chat">책상 확인 없이 연습합니다.</p>
        <Button size="small" onClick={() => onSkipChange(false)}>
          책상 확인하기
        </Button>
      </div>
    );
  }
  return (
    <>
      <p className="mt-2 mb-6 leading-[1.7]">
        휴대폰 화면을 따라 해 주세요. 신분증도 함께 치웁니다.
      </p>
      <p role="status" className="leading-[1.7] font-semibold text-ink">
        {describeNextStep(found)}
      </p>
      {isPractice && (
        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={() => onSkipChange(true)}>
            책상 확인 없이 연습하기
          </Button>
          <p className="text-chat">
            휴대폰에서 건너뛰었으면 여기에서도 눌러 주세요.
          </p>
        </div>
      )}
    </>
  );
}
