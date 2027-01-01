'use client';

import {
  type ClaimInvite,
  CONSENT_NOTICE_VERSION,
  type ConsentKind,
  getRequiredConsents,
} from '@project-c/contracts';
import { IconArrowRight } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icon';
import { ActionRow } from '../ui/layout';
import { ConsentDetails, CONSENTS, describeRetention } from './consent-details';

interface InviteConsentProps {
  readonly inviteToken: string;
  readonly company: string;
  readonly contact: string;
  readonly isProctored: boolean;
  /** 영상과 사진을 뺀 기록을 보관하는 날 */
  readonly retentionDays: number;
  readonly prepareHref: string;
}

/** 동의를 저장하고 초대를 로그인한 계정에 묶은 다음 응시 준비로 넘어간다. */
export function InviteConsent({
  inviteToken,
  company,
  contact,
  isProctored,
  retentionDays,
  prepareHref,
}: InviteConsentProps) {
  const router = useRouter();
  const [agreed, setAgreed] = useState<readonly ConsentKind[]>([]);
  /** 내용을 열어 본 항목. 열어 보기 전에는 동의할 수 없다. */
  const [seen, setSeen] = useState<readonly ConsentKind[]>([]);
  /** 모달로 보고 있는 항목 */
  const [opened, setOpened] = useState<ConsentKind | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const required = getRequiredConsents(isProctored);
  const isReady = required.every((kind) => agreed.includes(kind));

  function open(kind: ConsentKind): void {
    setOpened(kind);
    setSeen((current) => [...current, kind]);
  }

  function change(kind: ConsentKind, isChecked: boolean): void {
    if (isChecked && !seen.includes(kind)) {
      open(kind);
      return;
    }
    setAgreed((current) => {
      const others = current.filter((other) => other !== kind);
      return isChecked ? [...others, kind] : others;
    });
  }

  async function claim(): Promise<void> {
    setIsSending(true);
    setMessage(null);
    const input: ClaimInvite = {
      consents: [...required],
      noticeVersion: CONSENT_NOTICE_VERSION,
    };
    try {
      const response = await fetch(
        `/api/invites/${encodeURIComponent(inviteToken)}/claim`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        },
      );
      if (response.ok) {
        router.push(prepareHref);
        return;
      }
      if ([401, 403, 409].includes(response.status)) {
        // 그사이에 로그인이 풀렸거나, 다른 계정에 묶였거나, 기간이 끝났다. 바뀐 상태를 다시 보여 준다.
        router.refresh();
      }
      setMessage(
        '동의를 저장하지 못했습니다. 화면을 확인하고 다시 눌러 주세요.',
      );
    } catch (error) {
      reportError(error);
      setMessage('동의를 저장하지 못했습니다. 네트워크를 확인해 주세요.');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <>
      <form
        className="mt-8 grid grid-cols-2 items-start gap-x-18 gap-y-[18px] max-lg:grid-cols-1"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isSending) {
            claim().catch(reportError);
          }
        }}
      >
        <div className="grid gap-3">
          <p className="leading-[1.7]">
            내용을 열어 본 다음 동의할 수 있습니다.{' '}
            {required.length > 1 && '모두 필수입니다. '}
            <strong className="font-[670] text-ink">
              동의하지 않을 수 있지만, 그러면 이 링크로 응시할 수 없습니다.
            </strong>{' '}
            다른 방법은 {company}의 채용 담당자에게 문의하세요. {contact}
          </p>
          {required.map((kind) => (
            <ConsentBox
              key={kind}
              {...CONSENTS[kind]}
              retention={describeRetention(kind, retentionDays)}
              isChecked={agreed.includes(kind)}
              onOpen={() => open(kind)}
              onChange={(isChecked) => change(kind, isChecked)}
            />
          ))}
        </div>
        <div>
          <Button
            type="submit"
            variant="primary"
            size="large"
            disabled={!isReady}
            aria-disabled={isSending}
            className="max-md:w-full"
          >
            동의하고 응시 준비하기
            <Icon icon={IconArrowRight} />
          </Button>
          <p className="mt-[11px] leading-[1.7]">
            <strong className="font-[670] text-ink">
              눌러도 시험은 시작되지 않습니다.
            </strong>{' '}
            응시 준비 화면으로 이동하고, 시간은 흐르지 않습니다. 동의하면 지금
            로그인한 계정으로만 응시할 수 있습니다.
          </p>
          <p role="alert" className="text-cell mt-2 text-red empty:hidden">
            {message}
          </p>
        </div>
      </form>
      <Dialog
        title={opened === null ? '' : CONSENTS[opened].title}
        isOpen={opened !== null}
        onClose={() => setOpened(null)}
      >
        {opened !== null && (
          <>
            <ConsentDetails kind={opened} isProctored={isProctored} />
            <p className="mt-4 font-[670] text-ink">
              {CONSENTS[opened].purpose} ·{' '}
              {describeRetention(opened, retentionDays)}
            </p>
          </>
        )}
        <ActionRow>
          <Button onClick={() => setOpened(null)}>닫기</Button>
          {opened !== null && !agreed.includes(opened) && (
            <Button
              variant="primary"
              onClick={() => {
                change(opened, true);
                setOpened(null);
              }}
            >
              동의하기
            </Button>
          )}
        </ActionRow>
      </Dialog>
    </>
  );
}

interface ConsentBoxProps {
  readonly title: string;
  readonly purpose: string;
  /** 언제까지 보관하는지 */
  readonly retention: string;
  readonly isChecked: boolean;
  readonly onChange: (isChecked: boolean) => void;
  /** 자세한 내용을 모달로 연다. */
  readonly onOpen: () => void;
}

function ConsentBox({
  title,
  purpose,
  retention,
  isChecked,
  onChange,
  onOpen,
}: ConsentBoxProps) {
  return (
    <div className="flex items-start rounded-control border border-control-border-hover has-checked:border-blue has-checked:bg-blue-selected">
      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-[13px] py-[17px] ps-[18px]">
        <input
          type="checkbox"
          required
          className="mt-0.5! size-5!"
          checked={isChecked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>
          <strong className="block text-[1rem] font-[670] text-ink">
            {title} 동의
          </strong>
          <span className="text-cell mt-0.5 block leading-[1.6]">
            {purpose} ·{' '}
            <strong className="font-[670] text-ink">{retention}</strong>
          </span>
        </span>
      </label>
      <button
        type="button"
        aria-label={`${title} 자세히`}
        className="text-cell min-h-11 shrink-0 cursor-pointer px-[18px] py-[17px] font-medium text-blue-hover hover:underline"
        onClick={onOpen}
      >
        자세히
      </button>
    </div>
  );
}
