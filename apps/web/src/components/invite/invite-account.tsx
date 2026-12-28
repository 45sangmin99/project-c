'use client';

import { useState } from 'react';
import { Button, ButtonLink } from '../ui/button';

interface LoginToPrepareProps {
  readonly loginHref: string;
}

/** 어느 계정으로 응시하는지 정해야 동의를 저장할 수 있어, 동의하기 전에 로그인하게 한다. */
export function LoginToPrepare({ loginHref }: LoginToPrepareProps) {
  return (
    <div className="mt-8">
      <ButtonLink
        href={loginHref}
        variant="primary"
        size="large"
        className="max-md:w-full"
      >
        로그인하고 응시 준비하기
      </ButtonLink>
      <p className="mt-[11px] max-w-[580px] leading-[1.7]">
        로그인한 다음 이 화면으로 돌아와 동의합니다. 처음 동의한 계정으로만
        응시할 수 있고, 나중에 바꿀 수 없습니다.
      </p>
    </div>
  );
}

interface OtherAccountProps {
  readonly userName: string;
  readonly contact: string;
  readonly loginHref: string;
}

/** 다른 계정에 묶인 초대를 열었을 때. 로그아웃하고 다시 로그인할 수 있게 한다. */
export function OtherAccount({
  userName,
  contact,
  loginHref,
}: OtherAccountProps) {
  const [hasFailed, setHasFailed] = useState(false);

  async function switchAccount(): Promise<void> {
    setHasFailed(false);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) {
        throw new Error(`로그아웃 실패: ${response.status}`);
      }
      window.location.assign(loginHref);
    } catch (error) {
      reportError(error);
      setHasFailed(true);
    }
  }

  return (
    <section aria-labelledby="other-account" className="mt-18">
      <h2 id="other-account" className="title-page">
        다른 계정으로 시작한 시험입니다
      </h2>
      <p className="mt-2 mb-6 max-w-[580px] leading-[1.7]">
        지금은 {userName} 계정으로 로그인했습니다. 처음 동의할 때 쓴 계정으로
        로그인해 주세요. 그런 적이 없다면 채용 담당자에게 알려 주세요. {contact}
      </p>
      <Button
        variant="primary"
        size="large"
        onClick={() => {
          switchAccount().catch(reportError);
        }}
      >
        다른 계정으로 로그인하기
      </Button>
      <p role="alert" className="text-cell mt-3 text-red empty:hidden">
        {hasFailed && '로그아웃하지 못했습니다. 다시 눌러 주세요.'}
      </p>
    </section>
  );
}
