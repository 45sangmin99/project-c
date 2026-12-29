'use client';

import { IconCameraRotate } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { Icon } from '../../ui/icon';
import { ActionRow } from '../../ui/layout';
import { switchCamera, usePhone } from './phone-session';

/** 카메라 화면의 구석에 겹쳐 둔다. 녹화하는 중이면 끊긴다고 알리고 한 번 더 묻는다. */
export function SwitchCameraButton() {
  const { session, isCameraOpening } = usePhone();
  const [isAsking, setIsAsking] = useState(false);
  const isRecording = session?.mode === 'exam' && session.startedAt !== null;

  function change(): void {
    setIsAsking(false);
    switchCamera().catch(reportError);
  }

  return (
    <>
      <button
        type="button"
        aria-label="앞뒤 카메라 바꾸기"
        disabled={isCameraOpening}
        className="absolute right-3 bottom-3 grid size-11 place-items-center rounded-round border border-on-fill/60 bg-ink text-on-fill"
        onClick={() => (isRecording ? setIsAsking(true) : change())}
      >
        <Icon icon={IconCameraRotate} size={22} />
      </button>
      <Dialog
        title="카메라를 바꿀까요?"
        isOpen={isAsking}
        onClose={() => setIsAsking(false)}
      >
        <p className="leading-[1.7]">
          바꾸는 동안 녹화가 끊기고, 끊긴 시간이 기록에 남을 수 있습니다.
        </p>
        <ActionRow>
          <Button onClick={() => setIsAsking(false)}>취소</Button>
          <Button variant="primary" onClick={change}>
            카메라 바꾸기
          </Button>
        </ActionRow>
      </Dialog>
    </>
  );
}
