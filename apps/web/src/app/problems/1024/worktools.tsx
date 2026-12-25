import { useEffect, useRef, useState } from 'react';
import {
  CodeXml,
  Compass,
  Download,
  FileCode2,
  Globe,
  Play,
  RotateCw,
} from 'lucide-react';
import { APPS, SYMBOLS } from './icons';
import type { AppId, AssistantId } from './icons';
import { reviewSchema } from './session';
import type { Work } from './session';
import styles from './worktools.module.css';

type WorkToolProps = {
  work: Work;
  onChange: (changes: Partial<Work>) => void;
  onOpen: (id: AppId) => void;
};

// Run only the document's inline JS and CSS in an opaque origin.
const PREVIEW_HEADER = `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
`;

function downloadFile(name: 'AGENTS.md' | 'index.html', contents: string) {
  const link = document.createElement('a');
  const type = name === 'AGENTS.md' ? 'text/markdown' : 'text/html';
  link.href = URL.createObjectURL(
    new Blob([contents], { type: type + ';charset=utf-8' }),
  );
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Browser({
  work,
  onChange,
  onOpen,
  preferred,
}: WorkToolProps & { preferred: AssistantId }) {
  const Icon = SYMBOLS[preferred];
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [reload, setReload] = useState(0);
  const hasPreview = Boolean(work.preview.trim());
  const isOutdated = work.preview !== work.source;

  useEffect(() => {
    function receiveReview(event: MessageEvent<unknown>) {
      if (
        work.submitted ||
        !frameRef.current ||
        event.source !== frameRef.current.contentWindow ||
        event.origin !== 'null'
      ) {
        return;
      }
      const result = reviewSchema.safeParse(event.data);
      if (!result.success) {
        return;
      }
      const next = work.reviews.filter(
        (review) => review.id !== result.data.id,
      );
      onChange({ reviews: [...next, result.data] });
    }
    window.addEventListener('message', receiveReview);
    return () => window.removeEventListener('message', receiveReview);
  }, [work.reviews, work.submitted, onChange]);

  function restoreReviews() {
    // Sandboxed srcDoc has an opaque origin, so it needs a wildcard target.
    frameRef.current?.contentWindow?.postMessage(work.reviews, '*');
  }

  return (
    <div className={styles.tool}>
      <div className={styles.toolbar}>
        <div className={styles.address}>
          <Globe size={14} />
          <span>{hasPreview ? 'index.html' : '시작 페이지'}</span>
          <button
            title="새로고침"
            aria-label="새로고침"
            disabled={!hasPreview}
            onClick={() => setReload((value) => value + 1)}
          >
            <RotateCw size={15} />
          </button>
        </div>
        <button
          title="개발 도구 열기"
          aria-label="개발 도구 열기"
          onClick={() => onOpen('code')}
        >
          <CodeXml size={18} />
        </button>
      </div>
      {hasPreview ? (
        <>
          {isOutdated && (
            <button className={styles.notice} onClick={() => onOpen('code')}>
              수정한 코드는 개발 도구에서 실행하면 반영됩니다.
            </button>
          )}
          <iframe
            key={reload}
            ref={frameRef}
            className={styles.frame}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            title="조사 도구 미리보기"
            srcDoc={PREVIEW_HEADER + work.preview}
            onLoad={restoreReviews}
          />
        </>
      ) : (
        <div className={styles.empty}>
          <Compass size={42} strokeWidth={1.3} />
          <h2>아직 실행한 웹앱이 없어요</h2>
          <p>
            {APPS[preferred]}에 제작을 요청하거나 개발 도구에서 코드를 실행해
            보세요.
          </p>
          <div>
            <button
              className={styles.primary}
              onClick={() => onOpen(preferred)}
            >
              <Icon size={15} />
              {APPS[preferred]}
            </button>
            <button onClick={() => onOpen('code')}>
              <CodeXml size={16} />
              개발 도구
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Editor({ work, onChange, onOpen }: WorkToolProps) {
  const hasSource = Boolean(work.source.trim());
  function run() {
    if (!hasSource || work.submitted) {
      return;
    }
    onChange({ preview: work.source });
    onOpen('browser');
  }
  return (
    <div className={styles.tool}>
      <div className={styles.toolbar}>
        <FileCode2 size={17} />
        <strong>index.html</strong>
        <button
          title="index.html 다운로드"
          aria-label="index.html 다운로드"
          disabled={!hasSource}
          onClick={() => downloadFile('index.html', work.source)}
        >
          <Download size={16} />
        </button>
        <button
          className={styles.primary}
          disabled={!hasSource || work.submitted}
          onClick={run}
        >
          <Play fill="currentColor" size={12} />
          실행
        </button>
      </div>
      <textarea
        className={styles.editor}
        aria-label="index.html 편집기"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        wrap="off"
        readOnly={work.submitted}
        value={work.source}
        placeholder="<!doctype html>"
        onChange={(event) => onChange({ source: event.target.value })}
        onKeyDown={(event) => {
          if (
            (event.metaKey || event.ctrlKey) &&
            event.key === 'Enter' &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            run();
          }
        }}
      />
      <div className={styles.status}>
        <span>외부 리소스 연결 제한</span>
        <span>
          {work.source !== work.preview ? '변경 사항 실행 필요' : 'HTML'}
        </span>
      </div>
    </div>
  );
}

export function Notes({ work, onChange }: WorkToolProps) {
  return (
    <div className={styles.tool}>
      <div className={styles.noteHeader}>
        <h2>AI 협업 기록</h2>
        <button
          title="AGENTS.md 다운로드"
          aria-label="AGENTS.md 다운로드"
          disabled={!work.notes.trim()}
          onClick={() => downloadFile('AGENTS.md', work.notes)}
        >
          <Download size={17} />
        </button>
      </div>
      <textarea
        className={styles.notes}
        aria-label="AI 협업 기록"
        readOnly={work.submitted}
        value={work.notes}
        onChange={(event) => onChange({ notes: event.target.value })}
        placeholder={
          'AI에 어떤 일을 맡겼나요?\n직접 확인한 내용과 남은 한계를 적어 보세요.'
        }
      />
      <div className={styles.status}>
        <span>AGENTS.md</span>
        <span>{work.notes.length.toLocaleString('ko-KR')}자</span>
      </div>
    </div>
  );
}
