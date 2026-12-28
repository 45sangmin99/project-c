'use client';

import type { PhoneStatus } from '@project-c/contracts';
import { IconDeviceMobileOff } from '@tabler/icons-react';
import { useId, useState } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { PhoneQrCode } from './phone-qr-code';

interface PhoneAlertProps {
  readonly sessionId: string;
  readonly status: Extract<PhoneStatus, 'lost' | 'camera-off'>;
  readonly isPractice: boolean;
}

/**
 * 휴대폰이 끊겨도 계속 풀 수 있게 한 줄로만 알린다. 내용 위에 띄우면 제출 버튼을 덮으므로 자리를 차지하게 둔다.
 * 직접 펼친 QR 코드만 내용 위에 겹친다.
 */
export function PhoneAlert({ sessionId, status, isPractice }: PhoneAlertProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();

  return (
    <section
      aria-label="휴대폰 연결"
      className="sticky top-0 z-(--z-header) shrink-0 border-b border-line bg-retry-bg text-body"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
        <Icon icon={IconDeviceMobileOff} className="text-red" />
        <p role="alert" className="text-cell">
          <strong className="font-semibold text-ink">
            {status === 'lost'
              ? '휴대폰 연결이 끊겼습니다.'
              : '휴대폰 카메라가 꺼졌습니다.'}
          </strong>{' '}
          {isPractice
            ? '실제 시험에서는 끊긴 시간이 기록에 남습니다.'
            : '계속 풀 수 있지만 끊긴 시간은 기록에 남습니다.'}
        </p>
        <Button
          size="small"
          className="ms-auto"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? 'QR 코드 접기' : '다시 연결하기'}
        </Button>
      </div>
      <div
        id={panelId}
        hidden={!isOpen}
        className="text-cell absolute top-full right-3 mt-2 max-h-[calc(100dvh-80px)] w-[460px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-panel border border-line bg-surface p-4 shadow-toast"
      >
        {isOpen && (
          <>
            <p className="mb-4 leading-[1.7]">
              휴대폰 화면을 다시 열면 저절로 이어집니다. 이어지지 않으면 QR
              코드를 찍어 주세요.
            </p>
            <PhoneQrCode sessionId={sessionId} />
          </>
        )}
      </div>
    </section>
  );
}
