'use client';

import { IconArrowRight, IconLock } from '@tabler/icons-react';
import type { Attempt, Trace } from '@project-c/contracts';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { TimeLeft } from '../../attempt/time-left';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { TextArea } from '../../ui/fields';
import { Icon } from '../../ui/icon';
import { ActionRow, Panel, Note, PanelHeading } from '../../ui/layout';
import { Tabs } from '../../ui/tabs';
import type { TrialExam } from '../assessment/trial-exam';
import {
  DRAFT,
  REFLECTION,
  lastDraft,
  finishAttempt,
  reflectionQuestion,
  remainingSeconds,
  saveDraft,
  submitWork,
  type TrialProblem,
} from './trial-records';
import { TrialAssistant, TrialResources } from './trial-tools';
import { describeTools } from '../assessment/exam-tools';

interface TrialWorkspaceProps {
  readonly online?: boolean;
  readonly exam: TrialExam;
  readonly attempt: Attempt;
  readonly onSave: (attempt: Attempt) => void;
}

function Brief({ problem }: { readonly problem: TrialProblem }) {
  return (
    <Panel>
      <h2 className="title-section">{problem.title}</h2>
      <p className="text-reading mt-3 whitespace-pre-wrap">
        {problem.scenario}
      </p>
      <p className="text-reading mt-2 whitespace-pre-wrap">
        {problem.instructions}
      </p>
      {problem.requirements.length > 0 && (
        <div className="mt-4 rounded-control bg-soft p-4">
          <h3 className="label-field">필수 요구사항</h3>
          <ul className="text-cell mt-2 grid list-disc gap-2 ps-5">
            {problem.requirements.map((requirement, index) => (
              <li key={index}>{requirement}</li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

export function TrialWorkspace({
  exam,
  attempt,
  onSave,
  online = false,
}: TrialWorkspaceProps) {
  const [session, setSession] = useState(attempt);
  const [activeId, setActiveId] = useState(
    attempt.traces.at(-1)?.problemId ?? exam.problems[0]?.id,
  );
  const [initialSeconds] = useState(() =>
    remainingSeconds(exam, attempt, Date.now()),
  );
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef(attempt);
  const pending = useRef<Attempt | null>(null);

  const problem =
    exam.problems.find((entry) => entry.id === activeId) ?? exam.problems[0];
  const events = session.traces.filter(
    (trace) => trace.problemId === problem?.id,
  );
  const submission = events.find((trace) => trace.type === 'submission');
  const fileName = submission ? REFLECTION : DRAFT;
  const value = editing ?? lastDraft(events, problem, fileName);
  const empty = exam.problems.filter(
    (item) =>
      !(
        item.id === problem.id
          ? value
          : lastDraft(session.traces, item, fileName)
      ).trim(),
  );
  const nextEmpty = empty.find((item) => item.id !== activeId);

  function commit(next: Attempt) {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    pending.current = null;
    setEditing(null);
    if (latest.current !== next) {
      latest.current = next;
      setSession(next);
      onSave(next);
    }
  }

  function flush() {
    if (pending.current) {
      commit(pending.current);
    }
  }

  // 창을 닫거나 다른 페이지로 이동해도 마지막 입력이 자동 저장 대기 중이면 먼저 반영한다.
  const saveOnExit = useEffectEvent(flush);
  useEffect(() => {
    const save = () => saveOnExit();
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);

  function freeze(expired: boolean) {
    const current = pending.current ?? latest.current;
    commit(submitWork(exam, current, expired));
    setConfirming(false);
  }

  function hasExpired() {
    if (!submission && remainingSeconds(exam, attempt, Date.now()) === 0) {
      freeze(true);
      return true;
    }
    return false;
  }

  function edit(text: string) {
    if (hasExpired()) {
      return;
    }
    setEditing(text);
    pending.current = saveDraft(latest.current, problem, fileName, text);
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
    }
    timer.current = window.setTimeout(flush, 750);
  }

  function record(traces: Trace[]) {
    if (canUseTools()) {
      const current = pending.current ?? latest.current;
      commit({ ...current, traces: [...current.traces, ...traces] });
    }
  }

  function canUseTools() {
    return (
      !latest.current.traces.some((trace) => trace.type === 'submission') &&
      !hasExpired()
    );
  }

  function selectProblem(id: string) {
    flush();
    setActiveId(id);
  }

  function submit() {
    setConfirming(false);
    if (submission) {
      flush();
      // 최종 저장에 실패해도 확인 질문을 다시 제출할 수 있도록 전환은 부모가 맡는다.
      onSave(finishAttempt(exam, latest.current));
    } else if (!hasExpired()) {
      freeze(false);
    }
  }

  if (!problem) {
    return <main className="container py-10">등록된 문제가 없습니다.</main>;
  }

  return (
    <main className="container pb-16">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface py-4">
        <div>
          <p className="label-head text-muted">
            {exam.jobRole} · {online ? '기업 평가' : '모의 응시'}
          </p>
          <h1 className="title-page">{exam.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {!submission && (
            <TimeLeft seconds={initialSeconds} onEnd={() => freeze(true)} />
          )}
          <Button variant="primary" onClick={() => setConfirming(true)}>
            {submission ? '응시 마치기' : '답안 제출'}
            <Icon icon={IconArrowRight} size={16} />
          </Button>
        </div>
      </div>
      <div className="mt-5 grid gap-4">
        {submission ? (
          <Note icon={IconLock}>
            {submission.actor === 'system'
              ? '제한 시간이 끝나 현재 답안이 자동 제출됐습니다.'
              : '제출한 답안은 수정할 수 없습니다.'}{' '}
            각 문제의 확인 질문에 AI 도움 없이 직접 답해 주세요.
          </Note>
        ) : (
          <p className="text-cell text-muted">
            답안은 {online ? '서버' : '이 브라우저'}에 자동 저장됩니다. 시간이
            끝나면 작성한 내용이 제출되고 확인 질문으로 넘어갑니다.
          </p>
        )}
        {!submission && exam.tools && (
          <div className="rounded-panel bg-soft p-4 text-cell">
            <strong>AI 도구의 모델</strong>
            <p className="mt-1 break-words">{describeTools(exam.tools)}</p>
            {(exam.tools['claude-code'] || exam.tools.codex) && (
              <p className="text-caption mt-1 text-muted">
                외부 도구는 본인 계정에서 지정된 모델만 사용해 주세요.
              </p>
            )}
          </div>
        )}
        {exam.problems.length > 1 && (
          <Tabs
            label="문제 선택"
            variant="chips"
            options={exam.problems.map((item, index) => ({
              value: item.id,
              label: `문제 ${index + 1}${empty.includes(item) ? '' : ' · 작성됨'}`,
            }))}
            value={activeId}
            onChange={selectProblem}
          />
        )}
      </div>
      <div
        key={problem.id}
        className="mt-5 grid items-start gap-5 lg:grid-cols-2"
      >
        <div className="grid min-w-0 gap-5">
          <Brief problem={problem} />
          {submission ? (
            <Panel>
              <h2 className="title-sub">제출한 답안</h2>
              <p className="text-reading mt-3 whitespace-pre-wrap">
                {submission.output || '작성한 답안이 없습니다.'}
              </p>
            </Panel>
          ) : (
            problem.resources.length > 0 && (
              <TrialResources
                problem={problem}
                traces={events}
                onRecord={record}
              />
            )
          )}
        </div>
        <div className="grid min-w-0 gap-5">
          <Panel>
            <PanelHeading
              title={submission ? '이해도 확인' : '답안 작성'}
              aside={
                <span className="text-caption text-muted">
                  {editing !== null ? '저장 중' : '자동 저장'}
                </span>
              }
            />
            <p className="text-cell mt-2 mb-3" id="answer-guide">
              {submission
                ? reflectionQuestion(problem)
                : problem.deliverables.join(' · ')}
            </p>
            <TextArea
              key={fileName}
              rows={9}
              value={value}
              onChange={(event) => edit(event.target.value)}
              onBlur={flush}
              aria-label={submission ? '이해도 답변' : '문제 답안'}
              aria-describedby="answer-guide"
              placeholder={
                submission
                  ? '내가 확인한 사실과 판단 근거를 적어 주세요.'
                  : '제출할 내용을 텍스트로 작성하세요.'
              }
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-caption text-muted tabular-nums">
                {value.length.toLocaleString('ko-KR')}자
              </span>
              {nextEmpty && (
                <Button
                  size="small"
                  onClick={() => selectProblem(nextEmpty.id)}
                >
                  미작성 문제로 이동
                </Button>
              )}
            </div>
          </Panel>
          {!submission && exam.tools?.assistant !== 'off' && (
            <TrialAssistant
              assistant={exam.tools?.assistant ?? 'choice'}
              problem={problem}
              traces={events}
              onRecord={record}
              canAsk={canUseTools}
            />
          )}
        </div>
      </div>
      <Dialog
        title={submission ? '응시를 마칠까요?' : '답안을 제출할까요?'}
        isOpen={confirming}
        onClose={() => setConfirming(false)}
      >
        <p>
          {submission
            ? '확인 질문의 답변을 저장하고 채점을 시작합니다.'
            : '모든 문제의 답안이 고정됩니다. 다음 단계에서는 본인이 내린 판단을 직접 설명합니다.'}
        </p>
        {empty.length > 0 && (
          <div className="mt-4 rounded-control bg-caution-bg p-3 text-caution-ink">
            <strong>
              {submission ? '미작성 확인 질문' : '미작성 답안'} {empty.length}개
            </strong>
            <p className="text-cell mt-1">
              {empty.map((item) => item.title).join(', ')}
            </p>
          </div>
        )}
        <ActionRow>
          <Button onClick={() => setConfirming(false)}>계속 작성</Button>
          <Button variant="primary" onClick={submit}>
            {submission ? '채점 시작' : '제출하고 확인 질문으로'}
          </Button>
        </ActionRow>
      </Dialog>
    </main>
  );
}
