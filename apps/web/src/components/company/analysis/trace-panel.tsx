import type { Attempt, GeneratedProblem, Trace } from '@project-c/contracts';
import {
  IconChevronDown,
  IconChevronRight,
  IconFileText,
  IconX,
} from '@tabler/icons-react';
import { useLayoutEffect, useId, useMemo, useRef, useState } from 'react';
import { IconButton, TextButton } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { buildTraceTree, formatElapsed, visibleTraces } from './analysis';

const ACTORS: Record<Trace['actor'], string> = {
  applicant: '지원자',
  ai: 'AI',
  tool: '도구',
  system: '시스템',
};

const EVENTS: Record<Trace['type'], string> = {
  prompt: '작업 요청',
  response: '응답',
  'tool-call': '도구 호출',
  'file-read': '파일 열람',
  'file-edit': '파일 편집',
  execution: '실행',
  submission: '최종 제출',
  answer: '제출 후 답변',
};

export function describeTrace(trace: Trace, startedAt: string): string {
  return `${formatElapsed(startedAt, trace.timestamp)} · ${ACTORS[trace.actor]} ${EVENTS[trace.type]}`;
}

export interface TraceContext {
  readonly problems?: readonly GeneratedProblem[];
  readonly attempt: Attempt;
  readonly onOpen: (trace: Trace) => void;
}

interface EvidenceLinksProps extends TraceContext {
  readonly traces: readonly Trace[];
}

export function EvidenceLinks({
  traces,
  attempt,
  onOpen,
  problems,
}: EvidenceLinksProps) {
  if (!traces.length) {
    return <span className="text-caption text-muted">연결된 기록 없음</span>;
  }
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {traces.map((trace) => (
        <TextButton
          key={trace.id}
          onClick={() => onOpen(trace)}
          aria-haspopup="dialog"
        >
          {problems &&
            problems.length > 1 &&
            '문제 ' +
              (problems.findIndex((item) => item.id === trace.problemId) + 1) +
              ' · '}
          {describeTrace(trace, attempt.startedAt)}
          <Icon icon={IconChevronRight} size={16} />
        </TextButton>
      ))}
    </div>
  );
}

interface TracePanelProps {
  readonly attempt: Attempt;
  readonly problems: readonly GeneratedProblem[];
  readonly initial: Trace;
  readonly onDismiss: () => void;
}

export function TracePanel({
  attempt,
  problems,
  initial,
  onDismiss,
}: TracePanelProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDialogElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const [current, setCurrent] = useState(initial);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo(() => buildTraceTree(attempt.traces), [attempt.traces]);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel?.showModal();
    selectedRef.current?.scrollIntoView({ block: 'nearest' });
    return () => {
      panel?.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  function toggle(id: string) {
    const changed = new Set(collapsed);
    if (!changed.delete(id)) {
      changed.add(id);
    }
    setCollapsed(changed);
  }
  const problem = problems.find(({ id }) => id === current.problemId);
  const visibleRows = visibleTraces(rows, collapsed);
  return (
    <dialog
      ref={panelRef}
      aria-labelledby={titleId}
      className="bg-surface text-body shadow-dialog fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-result overflow-hidden border-0 p-0 backdrop:bg-(--backdrop)"
      onCancel={onDismiss}
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          event.clientX < event.currentTarget.getBoundingClientRect().left
        ) {
          onDismiss();
        }
      }}
    >
      <div className="flex h-full flex-col">
        <div className="border-line flex items-center justify-between gap-3 border-b px-5 py-4">
          <h2 id={titleId} className="title-section">
            작업 기록{' '}
            <span className="text-caption text-muted">{rows.length}건</span>
          </h2>
          <IconButton label="작업 기록 닫기" onClick={onDismiss}>
            <Icon icon={IconX} size={20} />
          </IconButton>
        </div>
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,2fr)] md:grid-cols-[var(--side)_minmax(0,1fr)] md:grid-rows-1">
          <nav
            aria-label="작업별 기록"
            className="border-line overflow-auto overscroll-contain border-b p-3 md:border-r md:border-b-0"
          >
            {visibleRows.map(({ trace, depth, hasChildren }) => {
              const isCollapsed = collapsed.has(trace.id);
              const isActive = trace.id === current.id;
              return (
                <div
                  key={trace.id}
                  className={
                    depth === 0
                      ? 'flex items-center'
                      : depth === 1
                        ? 'border-line ml-3 flex items-center border-l pl-1'
                        : 'border-line ml-6 flex items-center border-l pl-1'
                  }
                >
                  {hasChildren ? (
                    <IconButton
                      aria-expanded={!isCollapsed}
                      label={`${describeTrace(trace, attempt.startedAt)} 하위 기록 ${isCollapsed ? '펼치기' : '접기'}`}
                      onClick={() => toggle(trace.id)}
                    >
                      <Icon
                        icon={isCollapsed ? IconChevronRight : IconChevronDown}
                        size={16}
                      />
                    </IconButton>
                  ) : (
                    <span className="w-icon-button shrink-0" />
                  )}
                  <button
                    type="button"
                    ref={isActive ? selectedRef : undefined}
                    aria-current={isActive ? 'true' : undefined}
                    className="text-caption min-h-control rounded-control hover:bg-soft aria-current:bg-blue-bg aria-current:text-blue-hover min-w-0 flex-1 px-2 py-1.5 text-left tabular-nums"
                    onClick={() => setCurrent(trace)}
                  >
                    {problems.length > 1 &&
                      '문제 ' +
                        (problems.findIndex(
                          (item) => item.id === trace.problemId,
                        ) +
                          1) +
                        ' · '}
                    {describeTrace(trace, attempt.startedAt)}
                    {trace.fileName && (
                      <span className="text-micro block truncate">
                        {trace.fileName}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </nav>
          <article
            key={current.id}
            className="min-w-0 overflow-auto overscroll-contain p-5 md:p-7"
          >
            <p className="text-caption text-muted">{problem?.title}</p>
            <h3 className="title-section mt-1">
              {describeTrace(current, attempt.startedAt)}
            </h3>
            {current.fileName && (
              <div className="text-cell mt-3 flex items-center gap-2">
                <Icon icon={IconFileText} size={16} />
                {current.fileName}
              </div>
            )}
            {current.parentId &&
              !attempt.traces.some(
                (trace) =>
                  trace.problemId === current.problemId &&
                  trace.id === current.parentId,
              ) && (
                <p className="text-caption text-caution-ink mt-3">
                  상위 기록을 찾지 못했습니다.
                </p>
              )}
            {(['input', 'output'] as const).map((key) => (
              <section key={key} className="mt-6">
                <h4 className="label-field m-0">
                  {key === 'input' ? '입력' : '출력'}
                </h4>
                <pre className="code-sample bg-soft rounded-panel mt-2 p-4 whitespace-pre-wrap wrap-anywhere">
                  {current[key] || '기록 없음'}
                </pre>
              </section>
            ))}
          </article>
        </div>
      </div>
    </dialog>
  );
}
