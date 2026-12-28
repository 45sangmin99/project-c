'use client';

import { IconArrowRight } from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, type FormEvent } from 'react';
import { Button } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';

export type AuthMode = 'login' | 'join';

const MIN_PASSWORD_LENGTH = 8;

interface AuthFormProps {
  readonly mode: AuthMode;
  /** 마친 뒤에 갈 주소. 이 사이트 안의 주소만 넣는다. */
  readonly nextHref: string;
  readonly submitLabel: string;
}

export function AuthForm({ mode, nextHref, submitLabel }: AuthFormProps) {
  const router = useRouter();
  const emailId = useId();
  const passwordId = useId();
  const nameId = useId();
  const isJoin = mode === 'join';

  // 회원 API가 생기면 여기서 보낸다. 지금은 입력한 값을 쓰지 않고 다음 화면으로 넘어간다.
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    router.push(nextHref);
  }

  return (
    <form
      onSubmit={submit}
      aria-label={isJoin ? '가입' : '로그인'}
      className="grid gap-[18px]"
    >
      {isJoin && (
        <div>
          <label
            htmlFor={nameId}
            className="label-field mb-[7px] block text-ink"
          >
            이름
          </label>
          <TextInput
            id={nameId}
            name="name"
            autoComplete="nickname"
            spellCheck={false}
            aria-describedby={`${nameId}-hint`}
            required
          />
          <p id={`${nameId}-hint`} className="text-cell mt-[7px]">
            다른 사람에게 이 이름으로 보입니다.
          </p>
        </div>
      )}
      <div>
        <label
          htmlFor={emailId}
          className="label-field mb-[7px] block text-ink"
        >
          이메일
        </label>
        <TextInput
          id={emailId}
          type="email"
          name="email"
          autoComplete={isJoin ? 'email' : 'username'}
          autoCapitalize="none"
          spellCheck={false}
          placeholder="name@example.com"
          aria-describedby={`${emailId}-error`}
          className="peer"
          required
        />
        <p
          id={`${emailId}-error`}
          className="text-cell mt-[7px] hidden text-(--chat-error) peer-[:user-invalid:not(:placeholder-shown)]:block"
        >
          이메일 주소가 완전하지 않아요. name@example.com처럼 적어 주세요.
        </p>
      </div>
      <div>
        <label
          htmlFor={passwordId}
          className="label-field mb-[7px] block text-ink"
        >
          비밀번호
        </label>
        <TextInput
          id={passwordId}
          type="password"
          name="password"
          autoComplete={isJoin ? 'new-password' : 'current-password'}
          minLength={isJoin ? MIN_PASSWORD_LENGTH : undefined}
          aria-describedby={isJoin ? `${passwordId}-rule` : undefined}
          required
        />
        {isJoin && (
          <p id={`${passwordId}-rule`} className="text-cell mt-[7px]">
            {MIN_PASSWORD_LENGTH}자 이상
          </p>
        )}
      </div>
      <Button type="submit" variant="primary" size="large" className="mt-1.5">
        {submitLabel}
        <Icon icon={IconArrowRight} size={17} />
      </Button>
      {!isJoin && (
        <Link
          href="/login/reset"
          className="label-button justify-self-center px-2 py-1 hover:text-blue-hover"
        >
          비밀번호 찾기
        </Link>
      )}
    </form>
  );
}
