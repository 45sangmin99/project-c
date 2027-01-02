'use client';

import {
  MUSINSA_CODEX,
  workspaceStatus,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { IconArrowUp, IconCheck, IconLoader2 } from '@tabler/icons-react';
import { api, describe } from '../practice/api';
import type { ProblemBrief } from '../practice/problem-panel';
import { useSettings } from './settings';
import './ade.css';

type Pair = { prompt: string; reply: string };
export function CodexStart({
  attempt,
  problem,
  adopt,
  notice,
}: {
  attempt: WorkspaceStatus;
  problem: ProblemBrief;
  adopt: (next: WorkspaceStatus, draft: string) => void;
  notice: string;
}) {
  const { theme } = useSettings();
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const messages = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const ready = attempt.state === 'READY' && attempt.loginReady;
  const path = '/' + attempt.attemptId;
  const active = !!(pairs.length || draft.trim() || pending);
  useEffect(() => {
    const box = messages.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [pairs, pending]);
  async function ask() {
    const prompt = draft.trim();
    if (!prompt || lock.current) return;
    lock.current = true;
    setPending(prompt);
    setError('');
    setDraft('');
    try {
      const { reply } = await api(
        path + '/codex/plan',
        z.object({ reply: z.string() }),
        { prompt, history: pairs.slice(-3) },
        undefined,
        AbortSignal.timeout(30000),
      );
      setPairs((prev) => [...prev, { prompt, reply }]);
    } catch (e) {
      setError(describe(e));
      setDraft(prompt);
    } finally {
      setPending('');
      lock.current = false;
    }
  }
  async function start() {
    if (lock.current || !ready) return;
    lock.current = true;
    setStarting(true);
    setError('');
    try {
      const result = await api(path + '/start', workspaceStatus, {
        provider: 'pi',
        model: MUSINSA_CODEX,
      });
      const context = pairs
        .slice(-2)
        .map((t) => '나: ' + t.prompt + '\nCodex: ' + t.reply)
        .join('\n\n');
      adopt(
        result,
        [context && '준비 중 대화\n' + context, draft]
          .filter(Boolean)
          .join('\n\n'),
      );
    } catch (e) {
      setError(describe(e));
      lock.current = false;
      setStarting(false);
    }
  }
  useEffect(() => {
    if (ready && !active && !error && !lock.current) void start();
  });
  return (
    <main
      data-ade=""
      data-theme={theme}
      className="flex h-dvh flex-col bg-(--ade-bg) text-(--ade-ink)"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-(--ade-line) px-5 py-3 text-sm">
        <a href="/problems/musinsa" className="font-medium">
          {problem.title}
        </a>
        <span
          role="status"
          className="flex items-center gap-2 text-(--ade-muted)"
        >
          {ready ? (
            <IconCheck size={16} />
          ) : (
            <IconLoader2 size={16} className="motion-safe:animate-spin" />
          )}
          {starting
            ? '풀이 화면 여는 중'
            : ready
              ? '실행 환경 준비 완료'
              : attempt.state === 'QUEUED'
                ? '실행 환경 배정 대기 중'
                : '실행 환경 준비 중'}
        </span>
      </header>
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,38%)_1fr] md:grid-cols-[minmax(0,2fr)_minmax(340px,3fr)] md:grid-rows-1">
        <article className="overflow-auto border-b border-(--ade-line) bg-(--ade-side) px-6 py-5 text-sm leading-7 whitespace-pre-wrap md:border-r md:border-b-0">
          <h1 className="mb-3 font-semibold">문제 설명</h1>
          {problem.request}
          {problem.sections?.map((s, i) => (
            <section key={i} className="mt-5">
              <h2 className="mb-2 font-medium">{s.title}</h2>
              {s.intro}
              <ul className="list-disc space-y-1 pl-4">
                {s.items.map((t, j) => (
                  <li key={j}>{t}</li>
                ))}
              </ul>
            </section>
          ))}
        </article>
        <section className="mx-auto flex min-h-0 w-full max-w-3xl flex-col gap-4 p-5 text-sm">
          <h2 className="font-semibold">
            Codex{' '}
            <span className="ml-2 font-normal text-(--ade-muted)">
              {MUSINSA_CODEX}
            </span>
          </h2>
          <div
            ref={messages}
            role="log"
            className="min-h-0 flex-1 space-y-5 overflow-y-auto leading-6 whitespace-pre-wrap [overflow-wrap:anywhere]"
          >
            {!active && (
              <p className="text-(--ade-muted)">
                문제의 요구사항과 구현 방법을 먼저 논의할 수 있어요. 파일 편집과
                실행은 환경이 준비되면 시작됩니다.
              </p>
            )}
            {pairs.map((t, i) => (
              <div className="space-y-4" key={i}>
                <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-(--ade-raise) px-4 py-2">
                  {t.prompt}
                </p>
                <p>{t.reply}</p>
              </div>
            ))}
            {pending && (
              <>
                <p className="ml-auto w-fit rounded-xl bg-(--ade-raise) px-4 py-2">
                  {pending}
                </p>
                <p>답변 작성 중…</p>
              </>
            )}
          </div>
          {(notice || error) && <p role="alert">{error || notice}</p>}
          <form
            className="flex items-end gap-2 rounded-xl border border-(--ade-line) p-3 focus-within:border-(--ade-muted)"
            onSubmit={(e) => {
              e.preventDefault();
              void ask();
            }}
          >
            <textarea
              className="min-w-0 flex-1 resize-none bg-transparent focus:outline-none"
              maxLength={2000}
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={starting || !!pending}
              placeholder="Codex에게 질문하기"
              aria-label="Codex에게 질문하기"
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void ask();
                }
              }}
            />
            <button
              aria-label="보내기"
              disabled={!draft.trim() || starting || !!pending}
              className="rounded-full bg-(--ade-solid) p-2 text-(--ade-on-solid) disabled:opacity-40"
            >
              <IconArrowUp size={17} />
            </button>
          </form>
          {ready && !starting && (
            <div className="flex items-center justify-end gap-3">
              {active && (
                <span className="text-xs text-(--ade-muted)">
                  최근 두 대화와 작성 중인 내용을 첫 요청의 초안으로 가져옵니다.
                </span>
              )}
              <button
                type="button"
                className="shrink-0 rounded-lg bg-(--ade-solid) px-4 py-2 text-(--ade-on-solid)"
                disabled={!!pending}
                onClick={() => void start()}
              >
                코딩 시작
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
