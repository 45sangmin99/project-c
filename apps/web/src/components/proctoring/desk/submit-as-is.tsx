'use client';

import { useState } from 'react';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { ActionRow } from '../../ui/layout';

interface SubmitAsIsProps {
  /** 연습이면 담당자가 보지 않는다. */
  readonly isPractice: boolean;
  /** 치울 것이 보이는지. 아니면 배치 사진에 모니터나 상반신이 안 나온 것이다. */
  readonly hasClutter: boolean;
  readonly isBusy: boolean;
  readonly className?: string;
  readonly onSubmit: () => void;
}

/** 치울 것이 보여도 그대로 제출한다. 모델이 틀릴 수 있어 막지 않고, 담당자에게 어떻게 보이는지 알리고 한 번 더 묻는다. */
export function SubmitAsIs({
  isPractice,
  hasClutter,
  isBusy,
  className,
  onSubmit,
}: SubmitAsIsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const label = isPractice ? '이대로 넘어가기' : '이대로 제출';
  return (
    <>
      <Button
        size="large"
        className={className}
        disabled={isBusy}
        onClick={() => setIsOpen(true)}
      >
        {label}
      </Button>
      <Dialog
        title={isPractice ? '이대로 넘어갈까요?' : '이대로 제출할까요?'}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      >
        <p className="leading-[1.7]">
          {isPractice && '실제 시험에서는 '}
          {hasClutter
            ? '표시한 것이 담당자에게 ‘치우지 않은 것으로 보임’으로 나옵니다.'
            : '모니터나 상반신을 찾지 못했다고 담당자에게 나옵니다.'}{' '}
          치울 필요가 없는 것을 잘못 표시했으면 그대로 내도 됩니다.
        </p>
        <ActionRow>
          <Button onClick={() => setIsOpen(false)}>취소</Button>
          <Button
            variant="primary"
            onClick={() => {
              setIsOpen(false);
              onSubmit();
            }}
          >
            {label}
          </Button>
        </ActionRow>
      </Dialog>
    </>
  );
}
