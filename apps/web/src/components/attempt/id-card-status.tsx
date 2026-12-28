'use client';

import { Button } from '../ui/button';
import { ReconnectPhone } from './phone-step';

interface IdCardStatusProps {
  /** 아직 감독을 만들고 있으면 undefined다. */
  readonly sessionId: string | undefined;
  readonly isUploaded: boolean;
  /** 연습에서는 건너뛸 수 있고, 사진이 휴대폰에만 있다. */
  readonly isPractice: boolean;
  readonly isSkipped: boolean;
  readonly onSkipChange: (isSkipped: boolean) => void;
}

/** 신분증은 휴대폰에서 찍고 가린다. 컴퓨터에는 올렸는지만 보여 준다. */
export function IdCardStatus({
  sessionId,
  isUploaded,
  isPractice,
  isSkipped,
  onSkipChange,
}: IdCardStatusProps) {
  if (isUploaded) {
    return (
      <p role="status" className="text-chat mt-[3px]">
        {isPractice ? '신분증을 확인했어요.' : '가린 신분증을 올렸어요.'} 다시
        찍으려면 휴대폰 화면에서 눌러 주세요.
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
      <p className="mt-2 mb-6 leading-[1.7]">
        휴대폰에서 카메라를 켜고 주민등록증이나 운전면허증을 비춰 주세요. 저절로
        찍고, 주소 같은 정보는 휴대폰에서 검게 칠합니다.
        {isPractice
          ? ' 연습에서는 확인한 다음 버립니다.'
          : ' 가린 사진만 올립니다.'}
      </p>
      <p role="status" className="leading-[1.7] font-semibold text-ink">
        휴대폰에서 신분증을 마치면 다음으로 넘어갑니다.
      </p>
      {sessionId !== undefined && <ReconnectPhone sessionId={sessionId} />}
      {isPractice && (
        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={() => onSkipChange(true)}>
            신분증 없이 연습하기
          </Button>
          <p className="text-chat">
            휴대폰에서 건너뛰었으면 여기에서도 눌러 주세요.
          </p>
        </div>
      )}
    </>
  );
}
