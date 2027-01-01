import { workspaceStatus } from '@project-c/contracts';
import { useEffect, useRef, useState } from 'react';
import { Button, ButtonLink } from '../../ui/button';
import { api, attemptPath, describe } from '../practice/api';
import { TrialRecord } from '../practice/trial-record';
import type { PracticeLink } from '../practice/use-practice-link';
import type { AdeWorkspaceProps } from './ade-workspace';

interface TrialReadyProps extends Pick<
  AdeWorkspaceProps,
  'attempt' | 'adopt' | 'serverNotice'
> {
  readonly link: PracticeLink;
}

const MODEL = 'raon-1-mini';

/** 체험용 실행기는 Pi로 고정된다. 회원용 도구 선택과 개인 계정 로그인을 열지 않는다. */
export function TrialReady({
  attempt,
  adopt,
  serverNotice,
  link,
}: TrialReadyProps) {
  const { connected, current, notice, reconnect } = link;
  const [error, setError] = useState('');
  const [delayed, setDelayed] = useState(false);
  const startingRef = useRef(false);
  const id = attempt.attemptId;
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(true), 15000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!connected || !current.loginReady || startingRef.current || error)
      return;
    if (current.provider !== 'pi' || !current.models.includes(MODEL)) {
      setError('체험용 Pi와 라온을 사용할 수 없어요.');
      return;
    }
    startingRef.current = true;
    void api(attemptPath(id, true) + '/start', workspaceStatus, {
      provider: 'pi',
      model: MODEL,
    })
      .then(adopt)
      .catch((err) => {
        startingRef.current = false;
        setError(describe(err));
      });
  }, [connected, current, error, id, adopt]);
  return (
    <main className="container grid min-h-dvh max-w-form content-center gap-5 py-12">
      <h1 className="title-dialog">비회원 체험</h1>
      <p role="status">
        {error || serverNotice || notice || 'Pi와 라온을 연결하고 있어요.'}
      </p>
      {(error || delayed || link.blocked) && (
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              setError('');
              reconnect();
            }}
          >
            다시 연결
          </Button>
          <ButtonLink href={'/problems/' + attempt.problemId}>
            문제로 돌아가기
          </ButtonLink>
        </div>
      )}
      <TrialRecord attempt={attempt} />
    </main>
  );
}
