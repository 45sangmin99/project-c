'use client';

import { IconExternalLink } from '@tabler/icons-react';
import type { FormEvent } from 'react';
import { Button, ButtonLink } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import type { AgentTool } from './tool-picker';

// 작업 공간의 도구가 로그인 주소와 코드를 알려 주기 전까지 쓰는 예시 값이다.
const SAMPLE_SIGN_IN_URLS: Readonly<Record<AgentTool, string>> = {
  'claude-code': 'https://claude.ai',
  codex: 'https://chatgpt.com',
};
const SAMPLE_DEVICE_CODE = 'ABCD-1234';

interface ToolSignInProps {
  readonly tool: AgentTool;
  readonly onSignIn: () => void;
}

/**
 * Claude Code는 로그인한 화면에 나온 코드를 여기에 붙여 넣고,
 * Codex는 여기에 나온 코드를 로그인 화면에 입력한다.
 */
export function ToolSignIn({ tool, onSignIn }: ToolSignInProps) {
  return (
    <>
      <p className="mt-[5px] leading-[1.7]">
        {tool === 'claude-code'
          ? '본인 계정으로 로그인하고, 화면에 나온 코드를 여기에 붙여 넣어 주세요.'
          : '본인 계정으로 로그인하고, 아래 코드를 그 화면에 입력해 주세요.'}
      </p>
      <div className="mt-5 mb-6">
        <ButtonLink
          href={SAMPLE_SIGN_IN_URLS[tool]}
          target="_blank"
          rel="noreferrer"
          variant="primary"
          size="large"
        >
          로그인 화면 열기
          <Icon icon={IconExternalLink} size={17} />
        </ButtonLink>
      </div>
      {tool === 'claude-code' ? (
        <PasteCodeForm onSignIn={onSignIn} />
      ) : (
        <DeviceCode onSignIn={onSignIn} />
      )}
      <p className="text-chat mt-3">
        로그인 정보는 저장하지 않으므로, 작업 공간을 다시 켜면 다시 로그인해야
        합니다.
      </p>
    </>
  );
}

interface CodeStepProps {
  readonly onSignIn: () => void;
}

function PasteCodeForm({ onSignIn }: CodeStepProps) {
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSignIn();
  }

  return (
    <form onSubmit={submit} className="max-w-[520px]">
      <label htmlFor="sign-in-code" className="label-field mb-2 block text-ink">
        로그인 코드
      </label>
      <div className="flex gap-2">
        <TextInput
          id="sign-in-code"
          autoComplete="off"
          spellCheck={false}
          placeholder="받은 코드 붙여 넣기"
          required
        />
        <Button type="submit" size="large">
          확인
        </Button>
      </div>
    </form>
  );
}

function DeviceCode({ onSignIn }: CodeStepProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-y border-line py-3.5">
      <div>
        <p className="label-field text-ink">입력할 코드</p>
        <p className="mt-1 font-mono text-[1.375rem] font-bold tracking-normal text-ink">
          {SAMPLE_DEVICE_CODE}
        </p>
      </div>
      <Button size="large" onClick={onSignIn}>
        로그인했어요
      </Button>
    </div>
  );
}
