'use client';

import { useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { AuthForm, type AuthMode } from './auth-form';

const MODES = [
  { value: 'login', label: '로그인' },
  { value: 'join', label: '가입' },
] as const;

const ACCOUNTS = [
  {
    when: '지금',
    name: 'Sphinx 계정',
    description: '푼 문제와 리포트를 저장하는 계정입니다.',
    isNow: true,
  },
  {
    when: '응시 준비에서',
    name: 'Claude Code 또는 Codex 계정',
    description:
      '본인 계정으로 로그인합니다. 그 비밀번호를 이 화면에 입력하지 마세요.',
    isNow: false,
  },
];

interface AuthPanelProps {
  readonly nextHref: string;
  /** 응시 준비를 누르고 왔으면 마친 뒤 그 화면으로 이어진다고 알린다. */
  readonly isPreparing: boolean;
}

export function AuthPanel({ nextHref, isPreparing }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const action = mode === 'login' ? '로그인' : '가입';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_420px] grid-rows-[auto_1fr] gap-x-28 gap-y-10 max-lg:grid-cols-1 max-lg:grid-rows-none max-lg:gap-y-7">
      <div>
        <h1 className="title-page">
          {isPreparing ? `${action}하면 응시 준비로 이어집니다` : action}
        </h1>
        <p className="mt-1.5">
          {mode === 'login'
            ? 'Sphinx 계정으로 로그인합니다.'
            : 'Sphinx 계정을 만듭니다.'}
          {isPreparing && ' 제한 시간은 아직 흐르지 않습니다.'}
        </p>
      </div>
      <div className="row-span-2 max-lg:row-span-1 max-lg:max-w-[520px]">
        <div
          role="group"
          aria-label="로그인과 가입"
          className="mb-[26px] grid grid-cols-2 border-b border-line"
        >
          {MODES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === mode}
              onClick={() => setMode(value)}
              className={joinClassNames(
                'label-tab -mb-px h-[46px] border-b-2',
                value === mode
                  ? 'border-blue font-bold text-blue-hover'
                  : 'border-transparent hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <AuthForm
          key={mode}
          mode={mode}
          nextHref={nextHref}
          submitLabel={isPreparing ? `${action}하고 응시 준비하기` : action}
        />
      </div>
      <section className="max-w-[580px]" aria-labelledby="accounts-title">
        <h2 id="accounts-title" className="title-sub mb-[13px]">
          AI 도구에는 따로 로그인합니다
        </h2>
        <ol>
          {ACCOUNTS.map(({ when, name, description, isNow }) => (
            <li
              key={name}
              className="grid grid-cols-[108px_minmax(0,1fr)] gap-x-5 gap-y-0.5 border-t border-line py-[17px] max-md:grid-cols-1"
            >
              <p
                className={joinClassNames(
                  'text-cell font-medium',
                  isNow && 'text-blue-hover',
                )}
              >
                {when}
              </p>
              <div>
                <h3 className="label-field">{name}</h3>
                <p className="text-cell mt-[3px]">{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
