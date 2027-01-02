import { useEffect, useState } from 'react';
import {
  browserAssistantStatus,
  type BrowserAssistantReply,
  type BrowserAssistantStatus,
} from '@project-c/contracts';
import { api, describe } from '../practice/api';

type Limits = Omit<BrowserAssistantStatus, 'history'>;

interface AssistantState {
  limits?: Limits;
  checking: boolean;
  failure: string;
  seconds: number;
  accept: (reply: BrowserAssistantReply) => void;
  reload: () => void;
}

export function attachmentUsage(
  paths: string[],
  tokens: Record<string, number> | undefined,
): { total?: number; unavailable?: string } {
  if (!tokens) return {};
  let total = 0;
  for (const path of paths) {
    if (!Object.hasOwn(tokens, path)) return { unavailable: path };
    total += tokens[path];
  }
  return { total };
}

export function useBrowserAssistant(
  attemptId: string | undefined,
  restore: (history: BrowserAssistantStatus['history']) => void,
): AssistantState {
  const [limits, setLimits] = useState<Limits>();
  const [failure, setFailure] = useState('');
  const [revision, setRevision] = useState(0);
  const [checking, setChecking] = useState(!!attemptId);
  const [seconds, setSeconds] = useState(0);

  function reload() {
    setFailure('');
    setChecking(true);
    setRevision((previous) => previous + 1);
  }

  useEffect(() => {
    if (!attemptId) return;
    const controller = new AbortController();
    let poll: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const { history, ...status } = await api(
          '/' + attemptId + '/agent',
          browserAssistantStatus,
          undefined,
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        );
        if (controller.signal.aborted) return;
        restore(history);
        setLimits(status);
        setChecking(false);
        // 응답 도중 새로고침해도 같은 질문을 다시 전송하지 않는다.
        if (status.pending) poll = setTimeout(() => void load(), 2000);
      } catch (error) {
        if (controller.signal.aborted) return;
        setChecking(false);
        setFailure(describe(error));
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(poll);
    };
  }, [attemptId, revision, restore]);

  useEffect(() => {
    if (!limits?.cooldownMs || !limits.remaining) {
      setSeconds(0);
      return;
    }
    // 탭을 전환해도 서버가 알려준 남은 시간만큼만 기다린다.
    const until = Date.now() + limits.cooldownMs;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const ms = Math.max(0, until - Date.now());
      setSeconds(Math.ceil(ms / 1000));
      if (ms) timer = setTimeout(tick, ms % 1000 || 1000);
    }
    tick();
    return () => clearTimeout(timer);
  }, [limits]);

  function accept({ limit, remaining, cooldownMs }: BrowserAssistantReply) {
    setLimits((old) => old && { ...old, limit, remaining, cooldownMs });
  }

  return { limits, checking, failure, seconds, accept, reload };
}
