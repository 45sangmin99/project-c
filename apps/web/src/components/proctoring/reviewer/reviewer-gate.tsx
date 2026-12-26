'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { Field, TextInput } from '../../ui/fields';
import { checkReviewer, loginReviewer, RequestError } from '../proctoring-api';
import { onLocked } from './reviewer-lock';

type GateState = 'checking' | 'failed' | 'locked' | 'open';

interface ReviewerGateProps {
  /** 로그인한 담당자에게만 보여 줄 칸. 열린 다음에 각자 기록을 읽는다. */
  readonly children: ReactNode;
}

/** 담당자로 로그인하지 않았으면 감독 기록 대신 비밀번호 입력 하나만 보여 준다. */
export function ReviewerGate({ children }: ReviewerGateProps) {
  const [state, setState] = useState<GateState>('checking');

  useEffect(() => {
    let isCurrent = true;
    checkReviewer()
      .then((isReviewer): GateState => (isReviewer ? 'open' : 'locked'))
      .catch((error: unknown): GateState => {
        reportError(error);
        return 'failed';
      })
      .then((nextState) => {
        if (isCurrent) {
          setState(nextState);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, []);
  useEffect(() => onLocked(() => setState('locked')), []);

  if (state === 'open') {
    return children;
  }
  return (
    <section
      aria-labelledby="reviewer-gate"
      className="mt-13 border-t border-line pt-9"
    >
      <h2 id="reviewer-gate" className="title-dialog">
        감독 기록
      </h2>
      {state === 'locked' ? (
        <ReviewerLogin onLogin={() => setState('open')} />
      ) : (
        <p role="status" className="text-chat mt-3.5">
          {state === 'checking'
            ? '감독 기록을 볼 수 있는지 확인하고 있습니다.'
            : '감독 기록을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.'}
        </p>
      )}
    </section>
  );
}

interface ReviewerLoginProps {
  readonly onLogin: () => void;
}

export function ReviewerLogin({ onLogin }: ReviewerLoginProps) {
  const [password, setPassword] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function login(): Promise<void> {
    setIsSending(true);
    setMessage(null);
    try {
      await loginReviewer(password);
      if (await checkReviewer()) {
        onLogin();
      } else {
        // 브라우저는 HTTPS와 localhost가 아니면 로그인 쿠키를 저장하지 않는다.
        setMessage(
          '이 주소에서는 로그인할 수 없습니다. localhost나 HTTPS 주소로 열어 주세요.',
        );
      }
    } catch (error) {
      setMessage(describeLoginFailure(error));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form
      className="mt-3.5 max-w-[420px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isSending) {
          login().catch(reportError);
        }
      }}
    >
      <p className="text-chat mb-4">
        지원자의 영상과 사진은 담당자만 볼 수 있습니다. 한 번 입력하면 12시간
        동안 다시 묻지 않습니다.
      </p>
      <Field label="담당자 비밀번호">
        <TextInput
          type="password"
          autoComplete="current-password"
          required
          maxLength={200}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      <p role="alert" className="text-chat mt-2 text-red empty:hidden">
        {message}
      </p>
      <div className="mt-3">
        <Button type="submit" variant="primary" aria-disabled={isSending}>
          확인
        </Button>
      </div>
    </form>
  );
}

export function describeLoginFailure(error: unknown): string {
  const status = error instanceof RequestError ? error.status : null;
  if (status === 401) {
    return '비밀번호가 맞지 않습니다.';
  }
  if (status === 429) {
    return '여러 번 틀렸습니다. 1분 뒤에 다시 입력해 주세요.';
  }
  reportError(error);
  return '확인하지 못했습니다. 다시 눌러 주세요.';
}
