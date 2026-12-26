'use client';

import type { ProctoringPhotos } from '@project-c/contracts';
import { hasFinishedDesk } from '../proctoring/desk/preparation-progress';
import { Button } from '../ui/button';
import { describeNextStep } from './desk-guide';

interface DeskStatusProps {
  readonly found: ProctoringPhotos | null;
  /** 휴대폰 없이 연습하면 책상도 찍을 수 없다. */
  readonly hasPhone: boolean;
  readonly canSkip: boolean;
  readonly isSkipped: boolean;
  readonly onSkipChange: (isSkipped: boolean) => void;
}

/** 책상은 휴대폰에서 확인하고 찍는다. 컴퓨터에는 어디까지 했는지와 다음 할 일을 보여 준다. */
export function DeskStatus({
  found,
  hasPhone,
  canSkip,
  isSkipped,
  onSkipChange,
}: DeskStatusProps) {
  if (hasFinishedDesk(found)) {
    return (
      <p className="text-chat mt-[3px]">
        책상을 정리하고 찍었어요. 다시 찍으려면 휴대폰 화면에서 눌러 주세요.
      </p>
    );
  }
  if (!hasPhone) {
    return (
      <p className="text-chat mt-[3px]">
        책상은 휴대폰으로 찍으므로 함께 건너뜁니다.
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
      <p className="mt-[5px] mb-3 leading-[1.7]">
        휴대폰 화면에 나온 대로 책상을 치우고, 책상과 주변을 10초 동안 찍은 다음
        책상 사진을 올려 주세요. 신분증은 찍기 전에 치워 주세요. 담당자가 영상과
        사진을 봅니다.
      </p>
      <p role="status" className="leading-[1.7] text-ink">
        {describeNextStep(found)}
      </p>
      {canSkip && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
          <Button onClick={() => onSkipChange(true)}>
            책상 확인 없이 연습하기
          </Button>
          <p className="text-chat">
            휴대폰에서 건너뛰었으면 여기에서도 눌러 주세요. 기업 시험에서는
            건너뛸 수 없습니다.
          </p>
        </div>
      )}
    </>
  );
}
