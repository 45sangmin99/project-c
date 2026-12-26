'use client';

import type { PhoneStatus } from '@project-c/contracts';
import { useState } from 'react';
import { PhoneQrCode } from '../proctoring/phone-qr-code';
import { skipPhone } from '../proctoring/proctoring-session';
import { Button } from '../ui/button';
import { describePhoneWait, type IdCardProgress } from './phone-guide';

interface PhoneStepProps {
  /** 아직 감독을 만들고 있으면 undefined다. */
  readonly sessionId: string | undefined;
  /** 아직 모르면 null이다. */
  readonly status: PhoneStatus | null;
  readonly idCard: IdCardProgress;
  readonly canSkip: boolean;
  readonly isSkipped: boolean;
  readonly onSkipChange: (isSkipped: boolean) => void;
  readonly hasPrepareFailed: boolean;
  readonly onRetryPrepare: () => void;
}

export function PhoneStep({
  sessionId,
  status,
  idCard,
  canSkip,
  isSkipped,
  onSkipChange,
  hasPrepareFailed,
  onRetryPrepare,
}: PhoneStepProps) {
  const [wantsNewCode, setWantsNewCode] = useState(false);
  const [skipError, setSkipError] = useState<string | null>(null);

  if (status === 'active') {
    return (
      <p className="text-chat mt-[3px]">
        휴대폰을 연결했어요. 시작하기 전에 모니터, 상반신, 손이 모두 보이게 옆에
        세워 주세요.
      </p>
    );
  }
  if (isSkipped) {
    return (
      <div className="mt-[3px] flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-chat">휴대폰 없이 연습합니다.</p>
        <Button size="small" onClick={() => onSkipChange(false)}>
          휴대폰 연결하기
        </Button>
      </div>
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

  async function skip(id: string): Promise<void> {
    setSkipError(null);
    try {
      await skipPhone(id);
      onSkipChange(true);
    } catch (error) {
      reportError(error);
      setSkipError('건너뛰지 못했습니다. 다시 눌러 주세요.');
    }
  }

  return (
    <>
      <p className="mt-[5px] mb-5 leading-[1.7]">
        휴대폰으로 옆모습을 녹화합니다. 앱은 설치하지 않습니다. 휴대폰의 소리는
        녹음하지 않고, 시작하기를 누르기 전에는 녹화하지 않습니다.
      </p>
      {status === 'camera-off' && !wantsNewCode ? (
        <>
          <p role="status" className="leading-[1.7] text-ink">
            휴대폰을 연결했습니다. {describePhoneWait(idCard)}
          </p>
          <Button
            size="small"
            className="mt-3"
            onClick={() => setWantsNewCode(true)}
          >
            QR 코드로 다시 연결하기
          </Button>
        </>
      ) : (
        <PhoneQrCode sessionId={sessionId} />
      )}
      {canSkip && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
          <Button
            onClick={() => {
              skip(sessionId).catch(reportError);
            }}
          >
            휴대폰 없이 연습하기
          </Button>
          <p className="text-chat">
            기업 시험에서는 휴대폰을 연결해야 시작할 수 있습니다.
          </p>
          <p role="alert" className="text-chat text-red empty:hidden">
            {skipError}
          </p>
        </div>
      )}
    </>
  );
}
