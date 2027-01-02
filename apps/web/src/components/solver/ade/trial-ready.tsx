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
  const [choice, setChoice] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const model =
    attempt.model ??
    (current.models.includes(choice) ? choice : current.models[0]);
  const choose = !attempt.model && current.models.length > 1;
  const startingRef = useRef(false);
  const id = attempt.attemptId;
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(true), 15000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!connected || !current.loginReady || startingRef.current || error)
      return;
    if (choose && !confirmed) return;
    if (
      current.provider !== 'pi' ||
      !model ||
      !current.models.includes(model)
    ) {
      setError('사용 가능한 코딩 모델이 없어요.');
      return;
    }
    startingRef.current = true;
    void api(attemptPath(id, true) + '/start', workspaceStatus, {
      provider: 'pi',
      model,
    })
      .then(adopt)
      .catch((err) => {
        startingRef.current = false;
        setConfirmed(false);
        setError(describe(err));
      });
  }, [connected, current, error, id, adopt, model, choose, confirmed]);
  return (
    <main className="container grid min-h-dvh max-w-form content-center gap-5 py-12">
      <h1 className="title-dialog">비회원 체험</h1>
      {choose && current.loginReady && (
        <>
          <label className="grid gap-2">
            사용할 모델
            <select
              value={model}
              disabled={confirmed}
              onChange={(e) => setChoice(e.target.value)}
              className="rounded-control border border-line p-3"
            >
              {current.models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <Button
            disabled={confirmed || !connected}
            onClick={() => {
              setError('');
              setConfirmed(true);
            }}
          >
            문제 시작
          </Button>
        </>
      )}
      <p role="status">
        {error ||
          serverNotice ||
          notice ||
          (choose && !confirmed
            ? '시작 후에는 모델을 바꿀 수 없습니다.'
            : 'Pi를 연결하고 있어요.')}
      </p>
      {(error || (delayed && !current.loginReady) || link.blocked) && (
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
