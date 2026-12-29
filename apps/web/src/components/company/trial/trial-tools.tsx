import { IconFileText, IconSend, IconSparkles } from '@tabler/icons-react';
import type { ExamTools, Trace } from '@project-c/contracts';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../ui/button';
import { TextArea } from '../../ui/fields';
import { Icon } from '../../ui/icon';
import { Panel, PanelHeading } from '../../ui/layout';
import { askRaon, ChatUnavailable } from './trial-chat';
import {
  askAssistant,
  inspectLines,
  makeTrace,
  type TrialProblem,
} from './trial-records';

interface TrialToolsProps {
  readonly problem: TrialProblem;
  readonly traces: readonly Trace[];
  readonly onRecord: (events: Trace[]) => void;
}

export function TrialResources({ problem, traces, onRecord }: TrialToolsProps) {
  const [open, setOpen] = useState<{ index: number; traceId: string } | null>(
    null,
  );
  const resource = open && problem.resources[open.index];
  const result =
    open &&
    traces.findLast(
      (trace) => trace.parentId === open.traceId && trace.type === 'execution',
    );

  function showFile(index: number) {
    if (open?.index === index) {
      setOpen(null);
      return;
    }
    const file = problem.resources[index];
    const trace = makeTrace(problem, {
      actor: 'applicant',
      type: 'file-read',
      input: file.name,
      output: file.content,
      fileName: file.name,
    });
    setOpen({ index, traceId: trace.id });
    onRecord([trace]);
  }

  return (
    <Panel>
      <h2 className="title-sub">업무 자료</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {problem.resources.map((file, index) => (
          <Button
            key={index}
            size="small"
            aria-expanded={index === open?.index}
            variant={index === open?.index ? 'subtle' : 'secondary'}
            onClick={() => showFile(index)}
          >
            <Icon icon={IconFileText} size={16} />
            <span className="whitespace-normal break-all">{file.name}</span>
          </Button>
        ))}
      </div>
      {open && resource && (
        <div className="mt-4">
          <pre className="code-sample max-h-side overflow-auto rounded-control bg-soft p-4 whitespace-pre-wrap">
            {resource.content}
          </pre>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="small"
              disabled={!!result}
              onClick={() =>
                onRecord([
                  makeTrace(problem, {
                    actor: 'tool',
                    type: 'execution',
                    parentId: open.traceId,
                    input: '원본 자료에서 반복 값 검사',
                    output: inspectLines(resource),
                    fileName: resource.name,
                  }),
                ])
              }
            >
              반복 값 검사
            </Button>
            <span role="status" className="text-caption">
              {result?.output}
            </span>
          </div>
        </div>
      )}
    </Panel>
  );
}

interface TrialAssistantProps extends TrialToolsProps {
  readonly assistant: Exclude<ExamTools['assistant'], 'off'>;
  readonly canAsk: () => boolean;
}

export function TrialAssistant({
  assistant,
  problem,
  traces,
  onRecord,
  canAsk,
}: TrialAssistantProps) {
  const [question, setQuestion] = useState('');
  const [selectedRaon, setUseRaon] = useState(false);
  const useRaon =
    assistant === 'raon-1-mini' || (assistant === 'choice' && selectedRaon);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const history = useRef<HTMLDivElement>(null);
  const messages = traces.filter(
    (trace) => trace.type === 'prompt' || trace.type === 'response',
  );

  // 문제를 이동하거나 답안을 고정하면 응답이 기존 회차에 늦게 추가되지 않도록 한다.
  useLayoutEffect(() => () => request.current?.abort(), [problem.id]);

  function addTurn(turn: Trace[]) {
    onRecord(turn);
    setQuestion('');
    requestAnimationFrame(() => {
      const box = history.current;
      if (box) {
        box.scrollTop = box.scrollHeight;
      }
    });
  }

  async function sendQuestion() {
    const text = question.trim();
    if (!text || request.current || !canAsk()) {
      return;
    }
    setError('');
    if (!useRaon) {
      addTurn(askAssistant(problem, text));
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setIsSending(true);
    try {
      const turn = await askRaon({
        problem,
        traces,
        question: text,
        signal: controller.signal,
      });
      if (!controller.signal.aborted && canAsk()) {
        addTurn(turn);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          assistant === 'raon-1-mini'
            ? '지정된 Raon 모델에 연결할 수 없습니다. 다시 시도하거나 담당자에게 알려 주세요.'
            : cause instanceof ChatUnavailable
              ? cause.message
              : '응답을 받지 못했습니다. 다시 시도하거나 모의 응답을 선택해 주세요.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setIsSending(false);
      }
    }
  }

  function cancelRequest() {
    request.current?.abort();
    request.current = null;
    setIsSending(false);
  }

  return (
    <Panel>
      <PanelHeading
        title="AI 대화"
        aside={
          assistant === 'choice' ? (
            <label className="label-button inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={useRaon}
                onChange={(event) => {
                  cancelRequest();
                  setError('');
                  setUseRaon(event.target.checked);
                }}
              />
              Raon으로 질문하기
            </label>
          ) : (
            <span className="text-caption text-muted">
              {useRaon ? 'Raon 1 Mini' : '모의 응답'} · 평가에서 지정
            </span>
          )
        }
      />
      <p className="text-caption mt-1 text-muted">
        {useRaon
          ? '질문을 보내면 현재 문제, 공개 자료, 이번 질문과 최근 4문답(모의 대화 포함)만 Raon에 전송됩니다. 개인정보를 입력하지 마세요.'
          : '모의 응답 · 문제와 자료에 맞춘 예시 답변입니다. 외부로 전송하지 않습니다.'}
      </p>
      <div
        ref={history}
        role="log"
        aria-label="이 문제의 대화"
        className="mt-3 grid max-h-side gap-3 overflow-y-auto"
      >
        {messages.map((trace) => (
          <div
            key={trace.id}
            className={
              trace.actor === 'applicant'
                ? 'rounded-panel bg-blue-bg p-3'
                : 'rounded-panel bg-soft p-3'
            }
          >
            <strong className="text-caption">
              {trace.actor === 'applicant'
                ? '나'
                : trace.input === '로컬 예시 응답'
                  ? 'AI 예시'
                  : 'Raon'}
            </strong>
            <p className="text-chat mt-1 whitespace-pre-wrap">
              {trace.type === 'prompt' ? trace.input : trace.output}
            </p>
          </div>
        ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void sendQuestion();
        }}
      >
        <TextArea
          aria-label="AI에게 질문"
          placeholder="어떤 자료부터 확인하면 될까?"
          value={question}
          readOnly={isSending}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.metaKey || event.ctrlKey) &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void sendQuestion();
            }
          }}
          maxLength={2000}
          rows={2}
        />
        {error && (
          <p className="text-caption text-red mt-2" role="alert">
            {error}
          </p>
        )}
        <div className="mt-2 flex items-center justify-end gap-2">
          {isSending ? (
            <>
              <span role="status" className="text-caption text-muted">
                응답을 기다리는 중…
              </span>
              <Button size="small" onClick={cancelRequest}>
                취소
              </Button>
            </>
          ) : (
            <Button type="submit" size="small" disabled={!question.trim()}>
              <Icon icon={useRaon ? IconSparkles : IconSend} size={16} />
              {error ? '다시 시도' : useRaon ? 'Raon에 보내기' : '질문 보내기'}
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}
