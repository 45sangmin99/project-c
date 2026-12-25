'use client';

import { IconArrowRight } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';

interface InviteConsentProps {
  readonly prepareHref: string;
}

/** 동의해야 응시 준비로 넘어간다. 동의를 저장하는 API가 생기면 넘어가기 전에 부른다. */
export function InviteConsent({ prepareHref }: InviteConsentProps) {
  const router = useRouter();
  const [hasConsented, setHasConsented] = useState(false);
  return (
    <form
      className="mt-8 grid grid-cols-2 items-start gap-x-18 gap-y-[18px] max-lg:grid-cols-1"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(prepareHref);
      }}
    >
      <label className="flex cursor-pointer items-start gap-[13px] rounded-control border border-control-border-hover px-[18px] py-[17px] has-checked:border-blue has-checked:bg-blue-selected">
        <input
          type="checkbox"
          required
          className="mt-0.5! size-5!"
          checked={hasConsented}
          onChange={(event) => setHasConsented(event.target.checked)}
        />
        <span>
          <strong className="block text-[1rem] font-[670] text-ink">
            응시 기록에 동의합니다
          </strong>
          <span className="text-cell mt-0.5 block leading-[1.6]">
            필수. 동의해야 응시할 수 있습니다.
          </span>
        </span>
      </label>
      <div>
        <Button
          type="submit"
          variant="primary"
          size="large"
          disabled={!hasConsented}
          className="max-md:w-full"
        >
          동의하고 응시 준비하기
          <Icon icon={IconArrowRight} />
        </Button>
        <p className="mt-[11px] leading-[1.7]">
          <strong className="font-[670] text-ink">
            눌러도 시험은 시작되지 않습니다.
          </strong>{' '}
          응시 준비 화면으로 이동하고, 시간은 흐르지 않습니다.
        </p>
      </div>
    </form>
  );
}
