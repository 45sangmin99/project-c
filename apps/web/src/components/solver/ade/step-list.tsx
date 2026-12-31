import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconEye,
  IconFilePlus,
  IconPencil,
  IconPlayerStop,
  IconSearch,
  IconSubtask,
  IconTerminal2,
  IconTool,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTreeFiles, useWork } from './ade-context';
import { CodeText } from './code-text';
import { ChangeCount, DiffView } from './diff-view';
import { languageOf } from './highlight';
import { joinClasses } from './join-classes';
import type { Step } from './sessions-state';
import { useStepDetails } from './step-details';

const kinds: Readonly<
  Record<string, { readonly label: string; readonly icon: typeof IconEye }>
> = {
  read: { label: '읽기', icon: IconEye },
  write: { label: '쓰기', icon: IconPencil },
  edit: { label: '고치기', icon: IconPencil },
  bash: { label: '실행', icon: IconTerminal2 },
  grep: { label: '찾기', icon: IconSearch },
  find: { label: '찾기', icon: IconSearch },
  ls: { label: '목록', icon: IconSearch },
};

interface StepListProps {
  readonly session: string;
  readonly steps: readonly Step[];
}

/** 하위 에이전트가 한 일은 그 에이전트를 부른 단계 아래에 모은다. */
export function StepList({ session, steps }: StepListProps) {
  const top = steps.filter((step) => !step.parent);
  const agents = top.filter((step) => step.tool === 'subagent');
  const running = agents.filter((step) => step.status === 'running').length;
  const firstAgent = agents.at(0)?.id;
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
      {top.map((step) =>
        step.tool !== 'subagent' ? (
          <StepRow key={step.id} session={session} step={step} />
        ) : (
          // 나란히 부른 에이전트는 한 상자에 모은다.
          step.id === firstAgent && (
            <li
              key={step.id}
              className="my-1 rounded-[12px] border border-(--ade-line) px-3 py-2"
            >
              <p className="flex items-center gap-2 text-(length:--ade-m)">
                <IconSubtask size={15} aria-hidden />
                <span className="font-medium">
                  하위 에이전트 {agents.length}개
                </span>
                {running > 0 && (
                  <span className="text-(--ade-muted)">
                    {running}개 동작 중
                  </span>
                )}
              </p>
              <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-0.5">
                {agents.map((agent) => (
                  <AgentRow
                    key={agent.id}
                    session={session}
                    agent={agent}
                    steps={steps.filter((item) => item.parent === agent.id)}
                  />
                ))}
              </ul>
            </li>
          )
        ),
      )}
    </ul>
  );
}

const duration = (ms?: number) =>
  ms === undefined ? '' : `${Math.max(1, Math.round(ms / 1000))}초`;

function AgentRow({
  session,
  agent,
  steps,
}: {
  readonly session: string;
  readonly agent: Step;
  readonly steps: readonly Step[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const Chevron = isOpen ? IconChevronDown : IconChevronRight;
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex min-h-7 w-full items-center gap-2 rounded-[7px] text-left text-(length:--ade-m) hover:bg-(--ade-raise)"
      >
        {agent.status === 'running' ? (
          <span className="mx-0.75 size-2 shrink-0 animate-pulse rounded-full bg-(--ade-run)" />
        ) : agent.status === 'done' ? (
          <IconCheck size={14} aria-hidden className="text-(--ade-add)" />
        ) : (
          <IconPlayerStop
            size={14}
            aria-hidden
            className="text-(--ade-muted)"
          />
        )}
        <span className="min-w-0 flex-1 truncate">{agent.target}</span>
        <span className="shrink-0 text-(length:--ade-s) text-(--ade-muted)">
          {agent.status === 'running'
            ? '동작 중'
            : agent.status === 'failed'
              ? '끝내지 못함'
              : duration(agent.durationMs)}
        </span>
        <Chevron size={14} aria-hidden className="text-(--ade-muted)" />
      </button>
      {isOpen && (
        <div className="ml-4.5 border-l border-(--ade-line) pl-2.5">
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
            {steps.map((step) => (
              <StepRow key={step.id} session={session} step={step} />
            ))}
          </ul>
          {agent.status !== 'running' && (
            <StepDetail session={session} step={agent} />
          )}
        </div>
      )}
    </li>
  );
}

function StepRow({
  session,
  step,
}: {
  readonly session: string;
  readonly step: Step;
}) {
  const { can } = useWork();
  const [isOpen, setIsOpen] = useState(false);
  const known = kinds[step.tool];
  const Icon =
    step.created && step.tool === 'write'
      ? IconFilePlus
      : (known?.icon ?? IconTool);
  const label =
    step.created && step.tool === 'write'
      ? '만들기'
      : (known?.label ?? step.tool);
  const canOpen = can('steps') && step.status !== 'running' && !step.blocked;
  const content = (
    <>
      <Icon size={15} aria-hidden className="text-(--ade-muted)" />
      <span className="shrink-0 font-medium">{label}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-(length:--ade-mono) tracking-normal text-(--ade-muted)">
        {step.target}
      </span>
      <StepResult step={step} />
    </>
  );
  const row =
    'flex min-h-7 w-full items-center gap-2 text-left text-(length:--ade-m)';
  return (
    <li>
      {canOpen ? (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className={row + ' rounded-[7px] hover:bg-(--ade-raise)'}
        >
          {content}
          {isOpen ? (
            <IconChevronDown
              size={14}
              aria-hidden
              className="text-(--ade-muted)"
            />
          ) : (
            <IconChevronRight
              size={14}
              aria-hidden
              className="text-(--ade-muted)"
            />
          )}
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
      {isOpen && canOpen && <StepDetail session={session} step={step} />}
    </li>
  );
}

const blocks: Readonly<Record<string, string>> = {
  denied: '거절함',
  restricted: '막음',
  cancelled: '멈춤',
};

function StepResult({ step }: { readonly step: Step }) {
  const text =
    step.status === 'running'
      ? '하는 중'
      : step.blocked
        ? (blocks[step.blocked] ?? '막음')
        : step.exitCode
          ? `종료 코드 ${step.exitCode}`
          : step.status === 'failed'
            ? '실패'
            : step.lines !== undefined
              ? `${step.lines}줄`
              : '';
  if (!text && step.added !== undefined) {
    return (
      <span className="text-(length:--ade-s)">
        <ChangeCount added={step.added} removed={step.removed} />
      </span>
    );
  }
  return (
    <span
      className={joinClasses(
        'shrink-0 text-(length:--ade-s)',
        step.status === 'failed' && !step.blocked
          ? 'text-(--ade-del)'
          : 'text-(--ade-muted)',
      )}
    >
      {text}
    </span>
  );
}

function StepDetail({
  session,
  step,
}: {
  readonly session: string;
  readonly step: Step;
}) {
  const detail = useStepDetails(session, step.id);
  const { open } = useTreeFiles();
  const box =
    'my-1 max-h-80 overflow-auto rounded-[10px] border border-(--ade-line) bg-(--ade-bg)';
  if (detail === undefined) {
    return (
      <p
        role="status"
        className="px-3 py-1.5 text-(length:--ade-s) text-(--ade-muted)"
      >
        내용을 불러오고 있습니다
      </p>
    );
  }
  if (!detail) {
    return (
      <p className="px-3 py-1.5 text-(length:--ade-s) text-(--ade-muted)">
        보관한 내용이 없습니다.
      </p>
    );
  }
  if (detail.kind === 'change') {
    return (
      <div className={box} tabIndex={0} aria-label={step.target + ' 변경'}>
        <button
          type="button"
          onClick={() => open(detail.path, true)}
          className="px-4 pt-2 text-(length:--ade-s) text-(--ade-blue) hover:underline"
        >
          {detail.path} 열기
        </button>
        <DiffView
          path={detail.path}
          before={detail.before ?? ''}
          after={detail.after ?? ''}
        />
      </div>
    );
  }
  return (
    <pre
      tabIndex={0}
      aria-label={step.target + ' 내용'}
      className={
        box +
        ' px-3.5 py-2.5 font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal whitespace-pre-wrap'
      }
    >
      <CodeText
        text={detail.text}
        language={step.tool === 'read' ? languageOf(step.target) : ''}
      />
    </pre>
  );
}
