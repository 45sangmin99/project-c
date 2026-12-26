'use client';

import type { PhonePairing } from '@project-c/contracts';
import { IconRefresh } from '@tabler/icons-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { createPhoneUrl } from './phone/phone-path';
import { createPhonePairing } from './proctoring-api';
import { createSerialQueue } from './serial-queue';

/** 마지막에 만든 토큰만 쓸 수 있다. 요청이 뒤섞이면 화면에 못 쓰는 코드가 남으므로 차례로 보낸다. */
const requestInOrder = createSerialQueue();

interface PhoneQrCodeProps {
  readonly sessionId: string;
}

/** 시간이 지나면 새 코드로 바꾼다. */
export function PhoneQrCode({ sessionId }: PhoneQrCodeProps) {
  const [pairing, setPairing] = useState<PhonePairing | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    requestInOrder(() => createPhonePairing(sessionId))
      .then((next) => {
        if (isCurrent) {
          setPairing(next);
          setHasFailed(false);
          timer = setTimeout(
            () => setRound((value) => value + 1),
            next.lifetimeMs,
          );
        }
      })
      .catch((error: unknown) => {
        reportError(error);
        if (isCurrent) {
          setPairing(null);
          setHasFailed(true);
        }
      });
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [sessionId, round]);

  return (
    <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
      <div className="grid size-[184px] shrink-0 place-items-center rounded-control border border-line bg-surface p-2.5">
        {pairing ? (
          <QRCodeSVG
            value={createPhoneUrl(location.origin, pairing.token)}
            size={162}
            title="휴대폰 연결 QR 코드"
          />
        ) : (
          <p role="status" className="text-chat px-3 text-center">
            {hasFailed
              ? 'QR 코드를 만들지 못했습니다. 네트워크를 확인하고 다시 만들어 주세요.'
              : 'QR 코드를 만들고 있어요.'}
          </p>
        )}
      </div>
      <div className="min-w-0 flex-[1_1_220px]">
        <ol className="grid list-decimal gap-1.5 ps-5 leading-[1.6]">
          <li>휴대폰의 카메라로 QR 코드를 찍고 링크를 엽니다.</li>
          <li>휴대폰 화면에서 ‘카메라 켜기’를 누릅니다.</li>
          <li>모니터, 상반신, 손이 모두 보이게 옆에 세워 둡니다.</li>
        </ol>
        <Button
          size="small"
          className="mt-4"
          onClick={() => setRound((value) => value + 1)}
        >
          <Icon icon={IconRefresh} size={15} />
          QR 코드 새로 만들기
        </Button>
      </div>
    </div>
  );
}
