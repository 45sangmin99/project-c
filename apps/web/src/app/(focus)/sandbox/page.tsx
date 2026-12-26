'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  leaveSandbox,
  redeemInvitation,
  sessionKey,
} from '@/components/solver/sandbox';
import { Button, ButtonLink } from '@/components/ui/button';
import { BackLink } from '@/components/ui/layout';

export default function SandboxPage() {
  const router = useRouter();
  const [linked, setLinked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setLinked(!!sessionKey()), []);
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <BackLink href="/problems">문제 목록</BackLink>
      <h1 className="title-page mt-12">개인 작업 공간</h1>
      <p className="mt-4 leading-7">
        이 탭에서 문제를 선택하면 실제 VS Code와 터미널을 사용할 수 있습니다. 한
        번의 초대로 한 문제를 풉니다.
      </p>
      <div className="my-6 grid gap-2 rounded-panel bg-soft p-5 text-cell">
        <p>개인 계정 로그인은 VS Code의 터미널에서만 진행합니다.</p>
        <p>
          제출 확인 또는 시간 만료 시 작업 폴더의 텍스트를 서버에 24시간
          보관합니다. 서버가 꺼져 있으면 다음 시작 때 만료된 기록을 지웁니다.
          제출 기록은 이 브라우저에도 남습니다. 저장 오류로 회수가 필요한 원본은
          관리자가 별도로 처리합니다.
        </p>
        <p>
          30분간 입력이 없으면 작업 환경이 종료됩니다. 개인 키나 비밀번호를 작업
          폴더에 저장하지 마세요.
        </p>
      </div>
      {linked ? (
        <div className="grid gap-3">
          <ButtonLink href="/problems" variant="primary">
            문제 선택하기
          </ButtonLink>
          <Button
            onClick={() => {
              if (
                window.confirm(
                  '이 탭의 인증을 지우면 작업 공간으로 돌아올 수 없습니다. 연결을 해제할까요?',
                )
              ) {
                leaveSandbox();
                setLinked(false);
              }
            }}
          >
            이 탭의 인증 지우기
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            setWaiting(true);
            setError('');
            try {
              await redeemInvitation(String(new FormData(form).get('code')));
              form.reset();
              setLinked(true);
              router.replace('/problems');
            } catch (reason) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : '인증 정보를 저장하지 못했습니다.',
              );
            } finally {
              setWaiting(false);
            }
          }}
        >
          <label className="label-field grid gap-2">
            일회용 초대 코드
            <input
              required
              name="code"
              type="password"
              autoComplete="off"
              maxLength={100}
              className="h-control rounded-control border border-control-border px-3"
            />
          </label>
          {error && (
            <p role="alert" className="text-red-hover">
              {error}
            </p>
          )}
          <Button type="submit" disabled={waiting} variant="primary">
            {waiting ? '인증 중…' : '인증하고 문제 선택하기'}
          </Button>
        </form>
      )}
    </main>
  );
}
