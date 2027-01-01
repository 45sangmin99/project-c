import { useEffect, useState } from 'react';
import {
  workspaceAnalysis,
  type WorkspaceAnalysis,
} from '@project-c/contracts';
import { api } from './api';

const reasons = {
  'no-files': '실행할 수 있는 파일을 찾지 못했어요.',
  layout: '채점기가 실행할 파일의 위치를 찾지 못했어요.',
  runtime: '제출한 프로그램에 필요한 실행 환경을 지원하지 않아요.',
  unverified: '실행 결과를 확인하기 어려워요.',
};

/** 기능 검사와 서술형 역량 평가는 서로 다른 결과다. 조회로 채점을 재실행하지 않는다. */
export function FunctionalCheck({ attemptId }: { readonly attemptId: string }) {
  const [result, setResult] = useState<WorkspaceAnalysis>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const signal = abort.signal;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let checks = 0;
    async function read() {
      try {
        const data = await api(
          '/' + attemptId + '/analysis',
          workspaceAnalysis,
          undefined,
          undefined,
          signal,
        );
        if (signal.aborted) return;
        setResult(data);
        if (data.state === 'pending' && checks++ < 3) {
          timer = setTimeout(() => void read(), 20000);
        }
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    }
    void read();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [attemptId, retry]);
  if (
    !failed &&
    (!result || !['review', 'functional', 'pending'].includes(result.state))
  )
    return null;
  return (
    <section
      aria-label="제출물 기능 검사"
      className="grid gap-1 px-6 py-4 text-sm md:px-8"
    >
      <h3 className="font-semibold">제출물 기능 검사</h3>
      <div role="status">
        {failed || result?.state === 'pending' ? (
          <>
            {failed
              ? '기능 검사 기록을 불러오지 못했어요.'
              : '기능 검사 결과가 아직 없어요.'}{' '}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setFailed(false);
                setResult(undefined);
                setRetry((n) => n + 1);
              }}
            >
              다시 확인
            </button>
          </>
        ) : result?.state === 'review' ? (
          <>
            <strong>검토 필요</strong> · {reasons[result.reason]} 점수는
            부여하지 않았어요.
          </>
        ) : (
          result?.state === 'functional' &&
          (result.observed === result.total ? (
            <strong>
              {result.total}점 중 {result.points}점
            </strong>
          ) : (
            <>
              부분 검사 · 확인한 {result.observed}점 중 {result.points}점이에요.
              확인하지 못한 {result.total - result.observed}점은 제외했어요.
            </>
          ))
        )}
      </div>
    </section>
  );
}
