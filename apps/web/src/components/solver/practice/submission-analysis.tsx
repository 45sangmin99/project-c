'use client';

import { useEffect, useState } from 'react';
import { Clock3, RefreshCw } from 'lucide-react';
import {
  coachingAnswer,
  workspaceAnalysis,
  type WorkspaceAnalysis,
} from '@project-c/contracts';
import { CoachingReport } from './coaching-report';
import { CoachingAgent } from './coaching-agent';
import { Button } from '../../ui/button';
import { api } from './api';
import styles from './submission.module.css';

export function SubmissionAnalysis({
  attemptId,
}: {
  readonly attemptId: string;
}) {
  const path = '/' + attemptId + '/analysis';
  const [result, setResult] = useState<WorkspaceAnalysis>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api(path, workspaceAnalysis, undefined, undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [path]);

  const scored = result && result.state !== 'pending' ? result : null;
  const query = scored?.demoId ? '?demoId=' + scored.demoId : '';
  async function refresh(generate: boolean) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      setResult(
        await api(path + query, workspaceAnalysis, generate ? {} : undefined),
      );
    } catch {
      // 분석 재시도 중에도 이미 확인한 점수와 작성 중인 리뷰는 유지한다.
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <CoachingReport
        scores={scored?.scores}
        demo={Boolean(scored?.demoId)}
        feedback={scored?.state === 'complete' ? scored.feedback : undefined}
        emptyChart={
          <div className={styles.waiting} role="status">
            <Clock3 size={28} aria-hidden />
            <strong>
              {busy
                ? '점수를 확인하고 있어요'
                : error
                  ? '점수를 불러오지 못했어요'
                  : '채점 대기 중이에요'}
            </strong>
            <p>채점이 끝나면 이 문제의 역량별 점수가 표시돼요.</p>
            {!busy && (
              <Button size="small" onClick={() => void refresh(false)}>
                <RefreshCw size={14} aria-hidden />
                {error ? '다시 시도' : '결과 확인'}
              </Button>
            )}
          </div>
        }
      >
        <div className={styles.waiting}>
          {error && scored ? (
            <p role="alert">
              피드백을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.
            </p>
          ) : !scored ? (
            <p>
              채점이 끝나면 풀이에 사용한 프롬프트와 점수를 바탕으로 강점과
              보완할 점을 확인할 수 있어요.
            </p>
          ) : scored.state === 'balanced' ? (
            <p>
              모든 역량의 점수가 같아 강점과 보완할 점을 따로 구분하지 않았어요.
            </p>
          ) : scored.state === 'insufficient' ? (
            <p>점수의 이유를 설명할 프롬프트나 평가 근거가 부족해요.</p>
          ) : scored.state === 'disabled' ? (
            <p>지금은 RAON 피드백을 사용할 수 없어요.</p>
          ) : busy ? (
            <p>RAON이 이번 풀이를 분석하고 있어요.</p>
          ) : (
            <p>
              분석 한 번에 RAON API를 두 번 호출해요. 이번 풀이의 프롬프트
              일부와 역량별 점수, 평가 근거를 RAON에 보내 분석해요.
            </p>
          )}
          {scored &&
            (scored.state === 'available' || scored.state === 'disabled') && (
              <Button
                disabled={busy}
                onClick={() => void refresh(scored.state === 'available')}
              >
                {error || scored.state === 'disabled'
                  ? '다시 시도'
                  : busy
                    ? '분석 중…'
                    : 'RAON 피드백 받기'}
              </Button>
            )}
        </div>
      </CoachingReport>
      {scored && (
        <CoachingAgent
          key={scored.demoId ?? JSON.stringify(scored.scores)}
          scores={scored.scores}
          unavailable={
            scored.state === 'disabled'
              ? '지금은 RAON에 연결할 수 없어요.'
              : undefined
          }
          ask={(question, signal) =>
            api(
              path + '/chat' + query,
              coachingAnswer,
              question,
              undefined,
              signal,
            )
          }
        />
      )}
    </>
  );
}
