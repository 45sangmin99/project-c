'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { getOperatorReply } from './operator-reply';
import { SymbolIcon } from './symbol';

const FILES = ['README.md', 'reports.csv', 'movement.csv'] as const;
type GameFile = (typeof FILES)[number];
type Message = { mine: boolean; text: string };
const WELCOME: Message = {
  mine: false,
  text: '안녕하세요, 라이브 운영팀 김운영입니다.\n어떤 점이 궁금하세요?',
};

function Readme() {
  return (
    <div className="readme" aria-label="과제 설명">
      <div>
        <strong>
          <b>#</b> 게임 어뷰징 조사 도구
        </strong>
      </div>
      <div />
      <div>
        <em>## 배경</em>
      </div>
      <div>
        동부 광산 개방 후 2주간 희귀 광석 가격이 <mark>40%</mark> 하락했습니다.
      </div>
      <div>밤샘 사냥과 대량의 골드 거래에 관한 신고도 늘었습니다.</div>
      <div />
      <div>
        <em>## 라이브 운영팀의 요청</em>
      </div>
      <div>신고 조사용 웹앱 개발</div>
    </div>
  );
}

function Records({ name }: { name: Exclude<GameFile, 'README.md'> }) {
  const [rows, setRows] = useState<string[][]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function loadRows() {
      const result = await fetch('/game-ops/' + name, {
        signal: controller.signal,
      });
      if (!result.ok) {
        throw new Error('자료를 읽을 수 없습니다.');
      }
      const csv = await result.text();
      setRows(
        csv
          .trim()
          .split(/\r?\n/)
          .map((row) => row.split(',')),
      );
    }
    loadRows().catch(() => {
      if (!controller.signal.aborted) {
        setFailed(true);
      }
    });
    return () => controller.abort();
  }, [name]);
  if (failed) {
    return (
      <p role="alert">자료를 불러오지 못했습니다. 파일을 다시 열어 주세요.</p>
    );
  }
  if (!rows.length) {
    return <p role="status">자료를 여는 중…</p>;
  }
  return (
    <table className="records" aria-label={name}>
      <thead>
        <tr>
          {rows[0].map((field) => (
            <th key={field}>{field}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.slice(1).map((row, i) => (
          <tr key={i}>
            {row.map((field, j) => (
              <td key={j}>{field}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type WorkspaceProps = {
  selected: GameFile;
  selectFile: (file: GameFile) => void;
  messages: Message[];
  onAsk: (text: string) => void;
  onReset: () => void;
};

function Workspace({
  selected,
  selectFile,
  messages,
  onAsk,
  onReset,
}: WorkspaceProps) {
  const threadRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) {
      thread.scrollTop = thread.scrollHeight;
    }
  }, [messages]);
  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = new FormData(event.currentTarget).get('question');
    if (typeof question === 'string' && question.trim()) {
      onAsk(question.trim());
      event.currentTarget.reset();
    }
  }
  return (
    <div
      className={'workspace' + (selected === 'README.md' ? '' : ' data-mode')}
    >
      <div className="editor">
        <div className="window">
          <i aria-hidden="true">
            <b />
            <b />
            <b />
          </i>
          <span>예제 미리보기</span>
          <span>
            <SymbolIcon name="time" size={15} /> 120분
          </span>
        </div>
        <div className="file-bar" role="group" aria-label="예제 파일">
          {FILES.map((file) => (
            <button
              key={file}
              type="button"
              aria-pressed={selected === file}
              onClick={() => selectFile(file)}
            >
              {file === 'README.md' ? (
                <SymbolIcon name="file" size={16} />
              ) : (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="#5dd3ac"
                  strokeWidth="1.4"
                  aria-hidden="true"
                >
                  <rect x="1" y="2" width="14" height="12" rx="2" />
                  <path d="M1 6h14M1 10h14M6 6v8" />
                </svg>
              )}
              {file}
            </button>
          ))}
        </div>
        <div className="file-view" tabIndex={0}>
          {selected === 'README.md' ? (
            <Readme />
          ) : (
            <Records name={selected} key={selected} />
          )}
        </div>
        <div className="status-bar">
          <span>
            <SymbolIcon name="folder" size={15} />
            {selected === 'README.md' ? 'workspace' : 'uploads'}
          </span>
          {selected === 'README.md' ? (
            <span>Markdown</span>
          ) : (
            <a href={'/game-ops/' + selected} download>
              CSV 다운로드
            </a>
          )}
        </div>
      </div>
      <div className="operator">
        <div className="operator-title">
          <i>
            <SymbolIcon name="headset" size={21} />
          </i>
          <strong>김운영</strong>
          <span>라이브 운영팀</span>
          <button
            className="icon-button"
            title="대화 초기화"
            aria-label="대화 초기화"
            type="button"
            onClick={onReset}
            disabled={messages.length === 1}
          >
            <SymbolIcon name="reset" size={16} />
          </button>
        </div>
        <div
          className="thread"
          ref={threadRef}
          role="log"
          aria-label="담당자와의 모의 대화"
          aria-live="polite"
        >
          {messages.map((message, index) => (
            <p className={message.mine ? 'outgoing' : 'incoming'} key={index}>
              {message.text}
            </p>
          ))}
        </div>
        <form onSubmit={ask}>
          <input
            placeholder="담당자에게 질문하세요"
            aria-label="김운영에게 질문"
            name="question"
            maxLength={300}
            autoComplete="off"
            required
          />
          <button type="submit" aria-label="질문 보내기">
            <SymbolIcon name="send" size={17} />
          </button>
        </form>
      </div>
    </div>
  );
}

export function GamePreview() {
  const [selected, selectFile] = useState<GameFile>('README.md');
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  function ask(text: string) {
    setMessages((history) => [
      ...history,
      { mine: true, text },
      { mine: false, text: getOperatorReply(text, history.at(-1)?.text) },
    ]);
  }
  const workspaceProps = {
    selected,
    selectFile,
    messages,
    onAsk: ask,
    onReset: () => setMessages([WELCOME]),
  };
  return (
    <section className="hero" id="sample" aria-labelledby="sample-title">
      <div className="wrap hero-inner">
        <div className="intro">
          <span className="eyeline">실전 문제 미리보기</span>
          <h2 id="sample-title">게임 어뷰징 조사 도구</h2>
          <p>
            “광산이 열린 뒤로 신고가 밀리고 있어요.
            <br className="desktop-break" /> 신고를 조사할 때 쓸 웹앱을 만들어
            주세요.”
          </p>
          <p>운영팀에 무엇부터 물어보시겠어요?</p>
        </div>
        <Workspace {...workspaceProps} />
      </div>
    </section>
  );
}
