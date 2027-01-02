'use client';

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import type { BrowserAssistantReply } from '@project-c/contracts';
import { PracticeFailure } from '../practice/api';
import type { PracticeLink } from '../practice/use-practice-link';
import type { AssessmentSheet } from './assessment-sheet';
import { attachmentUsage, useBrowserAssistant } from './use-browser-assistant';
import styles from './assessment-assist.module.css';

export type AskAssistant = (
  question: string,
  files: string[],
  index: number,
  signal?: AbortSignal,
  retryOf?: string,
) => Promise<string | BrowserAssistantReply>;

interface AssessmentAssistProps {
  problem: AssessmentSheet;
  index: number;
  attached: string[];
  setAttached: Dispatch<SetStateAction<string[]>>;
  onClose: () => void;
  link?: PracticeLink;
  attemptId?: string;
  onAsk?: AskAssistant;
}

interface Turn {
  question: string;
  files: string[];
  index: number;
  answer?: string;
}

const instruction = '파일을 변경하지 말고 채팅으로만 답해 주세요.';
const contextStart = '\n\n[Sphinx · ';

// 실행기는 질문에 언급된 경로부터 읽는다. 첨부 원본을 웹소켓에 다시 싣지 않는다.
function liveQuestion(turn: Turn, isReport: boolean, link: PracticeLink) {
  const paths = new Set(link.files.map(({ path }) => path));
  const context = [
    isReport ? '서술형 과제' : `${turn.index + 1}번 문제`,
    ...turn.files.map((path) => '@' + path),
  ];
  if (paths.has('materials.md')) {
    context.push('자료 원문 @materials.md');
  }
  return (
    turn.question + contextStart + context.join(' · ') + ']\n' + instruction
  );
}

function ChatLine({ role, text }: PracticeLink['current']['messages'][number]) {
  if (role === 'agent') {
    return (
      <div className={styles.turn}>
        <p className={styles.answer}>{text}</p>
      </div>
    );
  }
  if (role !== 'user') return null;
  const end = ']\n' + instruction;
  const pos = text.endsWith(end) ? text.lastIndexOf(contextStart) : -1;
  return (
    <div className={styles.turn}>
      {pos >= 0 && (
        <small>{text.slice(pos + contextStart.length, -end.length)}</small>
      )}
      <p className={styles.question}>{pos < 0 ? text : text.slice(0, pos)}</p>
    </div>
  );
}

// 미리보기는 지문과 첨부 파일 이름만 사용하고 실제 모델에 전송하지 않는다.
function exampleReply(problem: AssessmentSheet, turn: Turn) {
  const { question, files, index } = turn;
  const mentions = problem.files.filter(
    ({ path }) => files.includes(path) || question.includes(path),
  );
  const isReport = problem.assessment === 'professional';
  const prompt = problem.questions[index];
  if (/제출|양식|보고서|작성/.test(question)) {
    return problem.submission;
  }
  if (problem.answerFormat === 'id-list-v1' && index > 0) {
    return index === 1
      ? '조건에 맞는 ID 한 개만 입력하세요. 입력 예시 X'
      : '조건에 맞는 ID를 알파벳순으로 정렬하고 쉼표로 구분하세요. 입력 예시 X,Z';
  }
  if (
    problem.answerFormat === 'decision-v1' &&
    /검산|확인|방법|어떻게|구분/.test(question)
  ) {
    return index === 2
      ? '마감 시각과 승인 상태를 먼저 확인하세요. 기록이 여러 건이면 같은 ID의 같은 항목끼리 묶어 보세요.'
      : '원본에서 먼저 검토 자격을 확인한 뒤, 자격이 있는 곳끼리 지침의 지표로 순위를 비교해 보세요.';
  }
  if (isReport && !problem.files.length && /검증|확인|테스트/.test(question)) {
    return (
      '각 요구사항에 대해 정상 입력과 예외 입력을 하나씩 만들고, 기대한 결과와 실제 결과가 같은지 확인하세요.\n\n' +
      problem.rules.join('\n')
    );
  }
  if (/검산|검증|확인|빠진/.test(question)) {
    return (
      '포함한 항목과 제외한 항목을 나눠 각각의 개수를 세어 보세요. 두 개수의 합이 원본 행 수와 일치하는지 확인한 뒤 경계값에 해당하는 행을 직접 다시 계산해 보세요.' +
      (problem.rules[0]
        ? '\n\n먼저 확인할 기준은 “' + problem.rules[0] + '”입니다.'
        : '')
    );
  }
  if (mentions.length) {
    return mentions
      .map(({ path }) => {
        if (path.endsWith('.pdf'))
          return path + '에서 적용 대상과 예외 조건을 구분해 적어 보세요.';
        if (path.endsWith('.xlsx'))
          return (
            path +
            '에서 원본 행을 유지한 채 ID와 기간으로 묶어 합계를 구하세요.'
          );
        if (path.endsWith('.txt'))
          return (
            path +
            '에서 중복 이벤트와 승인 상태를 확인한 뒤 조정할 값을 표시하세요.'
          );
        return (
          path +
          '에서 표의 열 이름과 단위를 읽고 ID별로 숫자를 옮겨 적어 보세요.'
        );
      })
      .join('\n\n');
  }
  if (isReport) {
    return (
      '이 순서대로 진행하며 단계마다 사용한 근거를 기록해 보세요.\n\n' +
      problem.questions
        .map(({ prompt }, i) => i + 1 + '. ' + prompt)
        .join('\n\n')
    );
  }
  return (
    (prompt?.choices.length
      ? '각 보기의 근거를 표로 정리해 보세요. 조건에 맞지 않은 보기를 제외할 때는 어느 기준에 어긋나는지 표시해 두세요.'
      : '결론을 먼저 한 문장으로 적고, 근거가 된 원본 수치와 판단 과정을 이어서 작성해 보세요.') +
    (problem.rules.length ? '\n\n' + problem.rules.join('\n') : '')
  );
}

export function AssessmentAssist({
  problem,
  index,
  attached,
  setAttached,
  onClose,
  onAsk,
  attemptId,
  link,
}: AssessmentAssistProps) {
  const [target, setTarget] = useState(index);
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const { limits, checking, failure, seconds, accept, reload } =
    useBrowserAssistant(attemptId, setTurns);
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [retry, setRetry] = useState<{
    id: string;
    message: string;
    files: string[];
    index: number;
  }>();
  const inFlight = useRef<AbortController | null>(null);
  useEffect(() => () => inFlight.current?.abort(), []);
  const isReport = problem.assessment === 'professional';
  const [pending, setPending] = useState<{
    requestId: string;
    files: string[];
  } | null>(null);
  const current = link?.current;
  const available =
    !link ||
    (link.connected &&
      !link.blocked &&
      link.current.loginReady &&
      link.current.provider === 'raon' &&
      link.current.state === 'RUNNING');
  const isBusy = current
    ? !!pending || !!current.active
    : turns.at(-1)?.answer === undefined && turns.length > 0;
  const hasMessages = current
    ? current.history.some(
        (line) => line.role === 'user' || line.role === 'agent',
      ) ||
      current.messages.length > 0 ||
      !!current.active
    : turns.length > 0;
  const { total: tokens, unavailable } = attachmentUsage(
    attached,
    limits?.attachmentTokens,
  );
  const overLimit =
    !!limits && tokens !== undefined && tokens > limits.attachmentLimit;
  const disabled =
    !available ||
    isBusy ||
    checking ||
    !!failure ||
    !!limits?.pending ||
    limits?.remaining === 0 ||
    seconds > 0 ||
    !!unavailable ||
    overLimit;
  const suggestions = !link
    ? []
    : isReport
      ? ['과제를 어떻게 나눠 진행할까?', '제출할 내용을 정리해 줘']
      : ['어떤 기준부터 살펴볼까?', '결과를 어떻게 검산할까?'];

  useEffect(() => setTarget(index), [index]);
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [
    turns,
    current?.history,
    current?.messages,
    current?.partial,
    current?.active,
  ]);

  // 실행기가 질문을 받기 전 연결이 끊기면 입력과 첨부를 남기고 자동 재전송하지 않는다.
  useEffect(() => {
    if (!pending) return;
    if (
      current?.active === pending.requestId ||
      current?.messages.some((line) => line.requestId === pending.requestId)
    ) {
      setPending(null);
      setText('');
      // 접수 확인을 기다리며 다음 질문에 추가한 자료는 남겨 둔다.
      setAttached((paths) =>
        paths.filter((path) => !pending.files.includes(path)),
      );
      return;
    }
    const timer = setTimeout(() => {
      setPending(null);
      setError(
        '질문 접수를 확인하지 못했어요. 대화 내역을 확인하고 다시 보내 주세요.',
      );
    }, 10000);
    return () => clearTimeout(timer);
  }, [pending, current?.active, current?.messages, setAttached]);

  function toggle(path: string) {
    setAttached(
      attached.includes(path)
        ? attached.filter((name) => name !== path)
        : [...attached, path],
    );
  }

  async function ask(message: string, retryOf?: string) {
    if (!message.trim() || disabled) return;
    const turn = {
      question: message.trim(),
      files: attached,
      index: isReport ? 0 : target,
    };
    if (link) {
      const requestId = crypto.randomUUID();
      if (
        link.send({
          type: 'chat.send',
          requestId,
          data: { text: liveQuestion(turn, isReport, link) },
        })
      ) {
        setPending({ requestId, files: turn.files });
        setText(turn.question);
        setError('');
        setIsOpen(false);
      } else {
        setError('연결 상태를 확인하고 다시 보내 주세요.');
      }
      return;
    }
    setRetry(undefined);
    setTurns([...turns, turn]);
    setText('');
    setAttached([]);
    setError('');
    setIsOpen(false);
    inputRef.current?.focus();
    const request = new AbortController();
    inFlight.current = request;
    try {
      const result = onAsk
        ? await onAsk(
            turn.question,
            turn.files,
            turn.index,
            request.signal,
            retryOf,
          )
        : exampleReply(problem, turn);
      const answer = typeof result === 'string' ? result : result.answer;
      if (!answer.trim()) throw new Error();
      if (typeof result !== 'string') accept(result);
      setTurns([...turns, { ...turn, answer }]);
    } catch (error) {
      if (error instanceof PracticeFailure && error.retryId)
        setRetry({
          id: error.retryId,
          message: turn.question,
          files: turn.files,
          index: turn.index,
        });
      setTurns(turns);
      setTarget(turn.index);
      setText(turn.question);
      setAttached((paths) => [...new Set([...turn.files, ...paths])]);
      if (attemptId) reload();
      setError(
        request.signal.aborted
          ? '답변 생성을 중단했어요.'
          : error instanceof PracticeFailure
            ? error.message
            : '답변을 받지 못했어요. 다시 보내 주세요.',
      );
    } finally {
      inFlight.current = null;
    }
  }

  return (
    <aside className={styles.panel} aria-label="AI 어시스트">
      <header className={styles.header}>
        <span className={styles.logo} aria-hidden="true" />
        <strong>AI 어시스트</strong>
        <span className={styles.badge}>
          {limits
            ? `${limits.remaining}/${limits.limit}회 남음`
            : link || onAsk
              ? 'RAON'
              : '예시 응답'}
        </span>
        <button type="button" aria-label="AI 어시스트 닫기" onClick={onClose}>
          <ArrowRight size={18} />
        </button>
      </header>
      <div className={styles.log} ref={logRef} role="log" aria-live="polite">
        {!hasMessages && !checking && !limits?.pending && (
          <>
            <p className={styles.intro}>
              {!link
                ? (isReport ? '과제 지문' : '공통 지문과 선택한 문항') +
                  '을 읽고 최근 질문과 답변 10쌍을 참고해요. 필요한 파일은 질문마다 다시 첨부해 주세요.'
                : isReport
                  ? '과제와 제공 자료에 관해 질문해 보세요.'
                  : `1~${problem.questions.length}번 문제에 관해 질문해 보세요.`}
            </p>
            {!link && (
              <div className={styles.tip}>
                <strong>질문 예시</strong>
                <p>
                  {problem.files.length
                    ? '첨부한 자료에서 기준을 충족하지 못한 항목과 그 이유만 알려 줘.'
                    : '지문에서 판단 기준과 예외 조건을 구분해 줘.'}
                </p>
              </div>
            )}
            {suggestions.map((message) => (
              <button
                className={styles.suggestion}
                key={message}
                type="button"
                disabled={!available || isBusy}
                onClick={() => void ask(message)}
              >
                {message}
                <ArrowUp size={15} />
              </button>
            ))}
          </>
        )}
        {current?.history.map((line, i) => (
          <ChatLine key={i} {...line} />
        ))}
        {current?.messages.map((line, i) => (
          <ChatLine key={i} {...line} />
        ))}
        {current?.active && (
          <ChatLine
            role="agent"
            text={current.partial || '답변을 준비하고 있어요…'}
          />
        )}
        {current?.interrupted && <p role="status">답변이 중단됐어요.</p>}
        {!link &&
          turns.map((turn, i) => (
            <div className={styles.turn} key={i}>
              <small>
                {isReport ? '서술형 과제' : `${turn.index + 1}번 문제`}
              </small>
              {turn.files.map((path) => (
                <span key={path}>
                  <Paperclip size={14} />
                  {path}
                </span>
              ))}
              <p className={styles.question}>{turn.question}</p>
              <p className={styles.answer}>
                {turn.answer ?? '답변을 준비하고 있어요…'}
              </p>
            </div>
          ))}
      </div>
      <form
        className={styles.composer}
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        {!available && <p role="status">RAON 연결을 확인하고 있어요.</p>}
        {checking && <p role="status">남은 횟수와 대화를 확인하고 있어요.</p>}
        {failure && (
          <p role="alert">
            {failure}{' '}
            <button type="button" className={styles.retry} onClick={reload}>
              다시 확인
            </button>
          </p>
        )}
        {!failure && !checking && limits?.pending && (
          <p role="status">보낸 질문의 답변을 기다리고 있어요.</p>
        )}
        {error && (
          <p role="alert">
            {error}{' '}
            {retry &&
              !disabled &&
              text.trim() === retry.message &&
              (isReport || target === retry.index) &&
              JSON.stringify(attached) === JSON.stringify(retry.files) && (
                <button
                  type="button"
                  className="underline"
                  disabled={disabled}
                  onClick={() => void ask(text, retry.id)}
                >
                  같은 요청 다시 보내기
                </button>
              )}
          </p>
        )}
        {isOpen && (
          <div
            className={styles.files}
            role="group"
            aria-label="제공 자료에서 선택"
          >
            {problem.files.map(({ path }) => (
              <label key={path}>
                <input
                  type="checkbox"
                  checked={attached.includes(path)}
                  onChange={() => toggle(path)}
                />
                {path}
                {limits && (
                  <small>
                    {limits.attachmentTokens[path] === undefined
                      ? '자료 확인 불가'
                      : limits.attachmentTokens[path].toLocaleString('ko-KR') +
                        ' 토큰'}
                  </small>
                )}
              </label>
            ))}
          </div>
        )}
        <div className={styles.tools}>
          {!isReport && (
            <label>
              <select
                aria-label="질문할 문제"
                value={target}
                onChange={(e) => setTarget(Number(e.target.value))}
              >
                {problem.questions.map((_, i) => (
                  <option key={i} value={i}>
                    {i + 1}번 문제
                  </option>
                ))}
              </select>
              <ChevronDown size={13} />
            </label>
          )}
          {!!problem.files.length && (
            <button
              type="button"
              aria-expanded={isOpen}
              disabled={!!pending}
              onClick={() => setIsOpen(!isOpen)}
            >
              <Paperclip size={14} />
              첨부 파일
              <ChevronDown size={13} />
            </button>
          )}
        </div>
        {!!attached.length && (
          <div className={styles.attached}>
            {attached.map((path) => (
              <button
                type="button"
                key={path}
                aria-label={path + ' 첨부 해제'}
                disabled={!!pending}
                onClick={() => toggle(path)}
              >
                {path}
                <X size={13} />
              </button>
            ))}
          </div>
        )}
        {!link && !attemptId && (
          <div className={styles.usage}>
            <span>실제 시험은 10회 · 질문 간격 30초</span>
            {!!problem.files.length && <span>첨부 한도 20,000 토큰</span>}
          </div>
        )}
        {limits && (
          <div className={styles.usage}>
            <span>
              {limits.remaining === 0
                ? '질문 횟수를 모두 사용했어요.'
                : seconds > 0
                  ? `다음 질문까지 ${seconds}초`
                  : '질문 간격 30초'}
            </span>
            {!!problem.files.length && (
              <span className={overLimit ? styles.exceeded : undefined}>
                첨부 {tokens?.toLocaleString('ko-KR') ?? '–'} /{' '}
                {limits.attachmentLimit.toLocaleString('ko-KR')} 토큰
              </span>
            )}
          </div>
        )}
        {unavailable && (
          <p role="alert">
            {unavailable} 자료를 읽을 수 없어요. 첨부를 해제해 주세요.
          </p>
        )}
        {overLimit && (
          <p role="alert">첨부 한도를 넘었어요. 파일을 나눠 질문해 주세요.</p>
        )}
        <div className={styles.input}>
          <textarea
            ref={inputRef}
            aria-label="AI에게 질문"
            rows={2}
            maxLength={8000}
            value={text}
            placeholder={
              !link
                ? problem.files.length
                  ? '필요한 자료는 매번 첨부해 주세요.'
                  : '필요한 내용과 요청을 함께 적어 주세요.'
                : '무엇을 도와드릴까요?'
            }
            readOnly={isBusy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void ask(text);
              }
            }}
          />
          {(link && current?.active) || (!link && onAsk && isBusy) ? (
            <button
              type="button"
              aria-label="답변 중단"
              title="답변 중단"
              disabled={!available}
              onClick={() => {
                if (link && current?.active) {
                  link.send({ type: 'chat.cancel', requestId: current.active });
                } else inFlight.current?.abort();
              }}
            >
              <Square size={18} />
            </button>
          ) : (
            <button
              disabled={disabled || !text.trim()}
              type="submit"
              aria-label="질문 보내기"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
