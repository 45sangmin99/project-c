import { useEffect, useRef, useState } from 'react';
import { ChevronRight, CircleCheck, CircleDashed } from 'lucide-react';
import { evaluate, GRADING_NOTE, QUESTIONS } from './session';
import type { Work } from './session';
import { APPS } from './icons';
import type { AppId, AssistantId } from './icons';
import styles from './panel.module.css';

export type PanelName =
  'paused' | 'help' | 'criteria' | 'exit' | 'submit' | 'questions' | 'expired';
type PanelProps = {
  panel: PanelName;
  preferred: AssistantId;
  work: Work;
  canSave: boolean;
  onPanel: (next: PanelName | null) => void;
  onOpen: (id: AppId) => void;
  onChange: (changes: Partial<Work>) => void;
  onSubmit: () => void;
};

function Questions({
  work,
  onChange,
  onPanel,
  onSubmit,
}: Pick<PanelProps, 'work' | 'onChange' | 'onPanel' | 'onSubmit'>) {
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isLast = index === QUESTIONS.length - 1;
  const answer = work.answers[index] ?? '';
  const canContinue = isLast
    ? QUESTIONS.every((_, position) => work.answers[position]?.trim())
    : !!answer.trim();

  useEffect(() => {
    inputRef.current?.focus();
  }, [index]);

  function advance() {
    if (isLast) {
      onSubmit();
    } else {
      setIndex(index + 1);
    }
  }

  return (
    <>
      <span className={styles.progress}>
        풀이 회고　{index + 1} / {QUESTIONS.length}
      </span>
      <h2 id="panel-title">{QUESTIONS[index]}</h2>
      <textarea
        ref={inputRef}
        aria-labelledby="panel-title"
        rows={6}
        maxLength={3000}
        value={answer}
        onChange={(event) => {
          const answers = [...work.answers];
          answers[index] = event.target.value;
          onChange({ answers });
        }}
      />
      <footer>
        {index > 0 ? (
          <button onClick={() => setIndex(index - 1)}>이전</button>
        ) : (
          <button
            onClick={() => onPanel(work.elapsed >= 7200 ? 'expired' : null)}
          >
            {work.elapsed >= 7200 ? '뒤로' : '작업으로 돌아가기'}
          </button>
        )}
        <button
          className={styles.primary}
          disabled={!canContinue}
          onClick={advance}
        >
          {isLast ? '답변 제출' : '다음'}
        </button>
      </footer>
    </>
  );
}

export function Panel({
  panel,
  preferred,
  work,
  canSave,
  onPanel,
  onOpen,
  onChange,
  onSubmit,
}: PanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function dismiss() {
    if (panel === 'expired') {
      return;
    }
    if (panel === 'questions' && work.elapsed >= 7200) {
      onPanel('expired');
      return;
    }
    onPanel(null);
  }
  function open(id: AppId) {
    onPanel(null);
    onOpen(id);
  }
  const hasApp = Boolean(work.preview.trim()) && work.preview === work.source;
  const hasNotes = Boolean(work.notes.trim());
  const cancel = <button onClick={dismiss}>취소</button>;
  const exit = (
    <a className={canSave ? styles.primary : styles.danger} href="/problems">
      {canSave ? '저장 후 나가기' : '저장하지 않고 나가기'}
    </a>
  );
  const storage = canSave
    ? '현재 브라우저에 자동 저장됩니다. 같은 브라우저에서 다시 열면 이어서 작업할 수 있어요.'
    : '브라우저에 저장할 수 없어요. 나가면 이번에 작업한 내용이 사라질 수 있어요.';
  function contents() {
    switch (panel) {
      case 'paused':
        return (
          <>
            <h2 id="panel-title">풀이를 일시 정지했어요</h2>
            <p>다시 시작할 때까지 남은 시간은 줄어들지 않아요.</p>
            <footer>
              <button onClick={() => onPanel('exit')}>나가기</button>
              <button className={styles.primary} onClick={dismiss}>
                계속 풀기
              </button>
            </footer>
          </>
        );
      case 'exit':
        return (
          <>
            <h2 id="panel-title">작업 환경에서 나갈까요?</h2>
            <p>{storage}</p>
            <footer>
              {cancel}
              {exit}
            </footer>
          </>
        );
      case 'help':
        return (
          <>
            <h2 id="panel-title">작업 환경 사용 방법</h2>
            <p>
              화면 아래 Dock에서 앱을 열 수 있어요. 창 제목을 끌어 옮기거나
              윈도우 메뉴에서 두 창을 나란히 배치하세요.
            </p>
            <p>
              Slack에서 김운영 님과 대화하세요. Finder의 자료를 Codex나 Claude에
              끌어 놓으면 분석을 요청할 수 있어요. 세 앱은 이 브라우저에서만
              동작하는 실습용입니다.
            </p>
            <p>
              Dock 오른쪽의 작업 환경 설정에서 기본 AI 앱과 시작 화면을 바꿀 수
              있어요. 두 AI 앱의 대화는 따로 저장되고 작업물은 공유됩니다.
            </p>
            <p>
              AI가 만든 웹앱은 Safari에서 실행됩니다. 개발 도구에서 직접 수정한
              뒤 실행할 수도 있어요.
            </p>
            <p>{storage}</p>
            <footer>
              <button onClick={() => onPanel('criteria')}>
                제출 및 평가 안내
              </button>
              <button className={styles.primary} onClick={dismiss}>
                확인
              </button>
            </footer>
          </>
        );
      case 'criteria':
        return (
          <>
            <h2 id="panel-title">제출 및 평가 안내</h2>
            <p>
              웹앱을 실행하고 메모에 협업 과정을 작성한 뒤 제출하세요.
              마지막으로 세 문항에 답하면 평가가 끝납니다.
            </p>
            <div className={styles.rows}>
              {evaluate(work).parts.map((part) => (
                <div key={part.item}>
                  {part.item}
                  <b>{part.max}점</b>
                </div>
              ))}
            </div>
            <p>{GRADING_NOTE}</p>
            <footer>
              <button className={styles.primary} onClick={dismiss}>
                확인
              </button>
            </footer>
          </>
        );
      case 'expired':
        return (
          <>
            <h2 id="panel-title">작업 시간이 끝났어요</h2>
            <p>
              마지막으로 실행한 웹앱과 지금까지 작성한 기록을 바탕으로 세 가지
              질문에 답해 주세요.
            </p>
            <footer>
              <button
                className={styles.primary}
                onClick={() => onPanel('questions')}
              >
                회고 시작
              </button>
            </footer>
          </>
        );
      case 'submit':
        return (
          <>
            <h2 id="panel-title">제출물 확인</h2>
            <p>
              마지막으로 실행한 웹앱과 협업 메모를 확인하세요. 회고를 시작하면
              타이머가 멈춥니다.
            </p>
            <div className={styles.rows}>
              <button
                onClick={() =>
                  open(
                    hasApp
                      ? 'browser'
                      : work.source.trim()
                        ? 'code'
                        : preferred,
                  )
                }
              >
                {hasApp ? <CircleCheck /> : <CircleDashed />}
                {hasApp
                  ? '조사 도구 실행 완료'
                  : work.source.trim()
                    ? '수정한 웹앱 실행 필요'
                    : APPS[preferred] + '에 웹앱 제작 요청하기'}
                <ChevronRight />
              </button>
              <button onClick={() => open('notes')}>
                {hasNotes ? <CircleCheck /> : <CircleDashed />}
                {hasNotes
                  ? 'AI 협업 기록 작성 완료'
                  : '메모에 AI 협업 기록 작성하기'}
                <ChevronRight />
              </button>
            </div>
            <footer>
              {cancel}
              <button
                className={styles.primary}
                disabled={!hasApp || !hasNotes}
                onClick={() => onPanel('questions')}
              >
                회고 시작
              </button>
            </footer>
          </>
        );
      case 'questions':
        return (
          <Questions
            work={work}
            onPanel={onPanel}
            onChange={onChange}
            onSubmit={onSubmit}
          />
        );
      default:
        throw new Error('알 수 없는 창 ' + (panel satisfies never));
    }
  }

  return (
    <dialog
      className={styles.panel}
      aria-labelledby="panel-title"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      {contents()}
    </dialog>
  );
}
