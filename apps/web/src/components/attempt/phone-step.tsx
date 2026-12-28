'use client';

import type { PhoneStatus } from '@project-c/contracts';
import { useState } from 'react';
import { PhoneQrCode } from '../proctoring/phone-qr-code';
import { Button } from '../ui/button';
import { describePhoneWait, type IdCardProgress } from './phone-guide';

interface PhoneStepProps {
  /** 아직 감독을 만들고 있으면 undefined다. */
  readonly sessionId: string | undefined;
  /** 아직 모르면 null이다. */
  readonly status: PhoneStatus | null;
  readonly idCard: IdCardProgress;
  /** 연습에서만 넣는다. */
  readonly onSkip?: () => void;
  readonly hasPrepareFailed: boolean;
  readonly onRetryPrepare: () => void;
}

export function PhoneStep({
  sessionId,
  status,
  idCard,
  onSkip,
  hasPrepareFailed,
  onRetryPrepare,
}: PhoneStepProps) {
  if (status === 'active') {
    return (
      <p className="text-chat mt-[3px]">
        휴대폰을 연결했어요. 다음 할 일은 휴대폰 화면에도 나옵니다.
      </p>
    );
  }
  if (hasPrepareFailed) {
    return (
      <>
        <p role="alert" className="mt-[5px] mb-4 leading-[1.7] text-red">
          감독을 준비하지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.
        </p>
        <Button variant="primary" onClick={onRetryPrepare}>
          다시 준비하기
        </Button>
      </>
    );
  }
  if (sessionId === undefined || status === null) {
    return (
      <p role="status" className="text-chat mt-[3px]">
        휴대폰을 연결할 준비를 하고 있어요.
      </p>
    );
  }

  return (
    <>
      <p className="mt-2 mb-6 leading-[1.7]">
        {onSkip
          ? '시험처럼 신분증과 책상을 찍고 휴대폰을 옆에 세워 봅니다. 앱은 설치하지 않습니다. 사진과 영상은 휴대폰에서만 확인하고 버립니다.'
          : '시험을 보는 옆모습을 녹화합니다. 앱은 설치하지 않고, 휴대폰의 소리는 녹음하지 않습니다.'}
      </p>
      {status === 'camera-off' ? (
        <>
          <p role="status" className="leading-[1.7] font-semibold text-ink">
            휴대폰을 연결했습니다. {describePhoneWait(idCard)}
          </p>
          <ReconnectPhone sessionId={sessionId} />
        </>
      ) : (
        <PhoneQrCode sessionId={sessionId} />
      )}
      {onSkip && (
        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={onSkip}>휴대폰 없이 연습하기</Button>
          <p className="text-chat">기업 시험에서는 꼭 연결해야 합니다.</p>
        </div>
      )}
    </>
  );
}

interface ReconnectPhoneProps {
  readonly sessionId: string;
}

/** 다른 휴대폰으로 바꾸거나 화면을 닫았을 때 쓴다. 누르기 전에는 새 코드를 만들지 않는다. */
export function ReconnectPhone({ sessionId }: ReconnectPhoneProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="mt-3">
      {isOpen ? (
        <PhoneQrCode sessionId={sessionId} />
      ) : (
        <Button size="small" onClick={() => setIsOpen(true)}>
          QR 코드로 다시 연결하기
        </Button>
      )}
    </div>
  );
}
