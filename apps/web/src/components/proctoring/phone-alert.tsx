'use client';

import type { PhoneStatus } from '@project-c/contracts';
import { IconDeviceMobileOff, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button, IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import { PhoneQrCode } from './phone-qr-code';

interface PhoneAlertProps {
  readonly sessionId: string;
  readonly status: Extract<PhoneStatus, 'lost' | 'camera-off'>;
}

/** 휴대폰이 끊겨도 계속 풀 수 있도록 화면을 가리지 않고 구석에서 알린다. */
export function PhoneAlert({ sessionId, status }: PhoneAlertProps) {
  const [isOpen, setIsOpen] = useState(false);
  const title =
    status === 'lost'
      ? '휴대폰 연결이 끊겼습니다'
      : '휴대폰 카메라가 꺼졌습니다';

  return (
    <section
      aria-label="휴대폰 연결"
      className="pointer-events-auto w-full max-w-[460px] rounded-panel border border-line bg-surface p-4 text-body shadow-toast"
    >
      <div className="flex items-center gap-3">
        <Icon icon={IconDeviceMobileOff} size={20} className="text-red" />
        <p role="alert" className="label-field text-ink">
          {title}
        </p>
        {isOpen ? (
          <IconButton
            label="접기"
            isCompact
            className="ms-auto"
            onClick={() => setIsOpen(false)}
          >
            <Icon icon={IconX} size={17} />
          </IconButton>
        ) : (
          <Button
            size="small"
            variant="subtle"
            className="ms-auto"
            onClick={() => setIsOpen(true)}
          >
            다시 연결하기
          </Button>
        )}
      </div>
      {isOpen && (
        <div className="text-cell mt-3 border-t border-line pt-4">
          <p className="mb-4 leading-[1.7]">
            휴대폰 화면을 다시 열면 저절로 이어집니다. 이어지지 않으면 QR 코드를
            찍어 주세요. 끊긴 시간은 기록에 남습니다.
          </p>
          <PhoneQrCode sessionId={sessionId} />
        </div>
      )}
    </section>
  );
}
