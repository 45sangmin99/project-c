'use client';

import { FILE_RETENTION_DAYS } from '@project-c/contracts';
import { IconArrowRight } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';

const FILE_RETENTION = `시작한 때부터 ${FILE_RETENTION_DAYS}일이 지나거나 담당자가 검토를 마치면 폐기합니다.`;

interface InviteConsentProps {
  readonly isProctored: boolean;
  /** 영상과 사진을 뺀 기록을 보관하는 날 */
  readonly retentionDays: number;
  readonly prepareHref: string;
}

/** 동의해야 응시 준비로 넘어간다. 동의를 저장하는 API가 생기면 넘어가기 전에 부른다. */
export function InviteConsent({
  isProctored,
  retentionDays,
  prepareHref,
}: InviteConsentProps) {
  const router = useRouter();
  const [hasConsented, setHasConsented] = useState(false);
  const [hasConsentedRecording, setHasConsentedRecording] = useState(false);
  const [hasConsentedPhotos, setHasConsentedPhotos] = useState(false);
  const [hasConsentedDesk, setHasConsentedDesk] = useState(false);
  const isReady =
    hasConsented &&
    ((hasConsentedRecording && hasConsentedPhotos && hasConsentedDesk) ||
      !isProctored);
  return (
    <form
      className="mt-8 grid grid-cols-2 items-start gap-x-18 gap-y-[18px] max-lg:grid-cols-1"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(prepareHref);
      }}
    >
      <div className="grid gap-3">
        <ConsentBox
          title="응시 기록에 동의합니다"
          retention={`${retentionDays}일 동안 보관한 뒤 삭제합니다.`}
          isChecked={hasConsented}
          onChange={setHasConsented}
        />
        {isProctored && (
          <>
            <ConsentBox
              title="화면, 웹캠, 마이크, 휴대폰 카메라 녹화에 동의합니다"
              retention={FILE_RETENTION}
              isChecked={hasConsentedRecording}
              onChange={setHasConsentedRecording}
            />
            <ConsentBox
              title="얼굴 사진과 개인정보를 가린 신분증 사진을 수집하고, 이 두 얼굴과 시험 중 웹캠의 얼굴을 비교하는 데 동의합니다"
              retention={FILE_RETENTION}
              isChecked={hasConsentedPhotos}
              onChange={setHasConsentedPhotos}
            />
            <ConsentBox
              title="시작하기 전에 책상과 휴대폰을 세운 자리를 찍은 사진, 방을 둘러보며 찍은 영상 수집에 동의합니다"
              retention={FILE_RETENTION}
              isChecked={hasConsentedDesk}
              onChange={setHasConsentedDesk}
            />
          </>
        )}
      </div>
      <div>
        <Button
          type="submit"
          variant="primary"
          size="large"
          disabled={!isReady}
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

interface ConsentBoxProps {
  readonly title: string;
  /** 언제까지 보관하는지 */
  readonly retention: string;
  readonly isChecked: boolean;
  readonly onChange: (isChecked: boolean) => void;
}

function ConsentBox({
  title,
  retention,
  isChecked,
  onChange,
}: ConsentBoxProps) {
  return (
    <label className="flex cursor-pointer items-start gap-[13px] rounded-control border border-control-border-hover px-[18px] py-[17px] has-checked:border-blue has-checked:bg-blue-selected">
      <input
        type="checkbox"
        required
        className="mt-0.5! size-5!"
        checked={isChecked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <strong className="block text-[1rem] font-[670] text-ink">
          {title}
        </strong>
        <span className="text-cell mt-0.5 block leading-[1.6]">
          필수. 동의해야 응시할 수 있습니다. {retention}
        </span>
      </span>
    </label>
  );
}
