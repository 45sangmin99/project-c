'use client';

import {
  HIDDEN_ON_ALL,
  HIDDEN_ON_DRIVER,
} from '../proctoring/identity/id-card-layout';
import { Button } from '../ui/button';

interface IdCardStatusProps {
  readonly isUploaded: boolean;
  /** 휴대폰 없이 연습하면 신분증도 찍을 수 없다. */
  readonly hasPhone: boolean;
  readonly canSkip: boolean;
  readonly isSkipped: boolean;
  readonly onSkipChange: (isSkipped: boolean) => void;
}

/** 신분증은 휴대폰에서 찍고 가린다. 컴퓨터에는 올렸는지만 보여 준다. */
export function IdCardStatus({
  isUploaded,
  hasPhone,
  canSkip,
  isSkipped,
  onSkipChange,
}: IdCardStatusProps) {
  if (isUploaded) {
    return (
      <p role="status" className="text-chat mt-[3px]">
        가린 신분증을 올렸어요. 다시 찍으려면 휴대폰 화면에서 눌러 주세요.
      </p>
    );
  }
  if (!hasPhone) {
    return (
      <p className="text-chat mt-[3px]">
        신분증은 휴대폰으로 찍으므로 함께 건너뜁니다.
      </p>
    );
  }
  if (isSkipped) {
    return (
      <div className="mt-[3px] flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-chat">신분증 없이 연습합니다.</p>
        <Button size="small" onClick={() => onSkipChange(false)}>
          신분증 찍기
        </Button>
      </div>
    );
  }
  return (
    <>
      <p className="mt-[5px] mb-3 leading-[1.7]">
        휴대폰 화면에 나온 대로 카메라를 켜고 주민등록증이나 운전면허증을 찍어
        주세요. {HIDDEN_ON_ALL.join(', ')}을 휴대폰에서 검게 칠하고,
        운전면허증은 {HIDDEN_ON_DRIVER.join(', ')}도 칠합니다. 직접 확인하고
        올린 가린 사진만 받습니다.
      </p>
      <p role="status" className="leading-[1.7] text-ink">
        신분증을 기다리고 있어요.
      </p>
      {canSkip && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
          <Button onClick={() => onSkipChange(true)}>
            신분증 없이 연습하기
          </Button>
          <p className="text-chat">
            휴대폰에서 건너뛰었으면 여기에서도 눌러 주세요. 기업 시험에서는
            신분증을 올려야 시작할 수 있습니다.
          </p>
        </div>
      )}
    </>
  );
}
