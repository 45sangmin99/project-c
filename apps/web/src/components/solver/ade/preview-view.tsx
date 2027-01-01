import {
  IconChevronDown,
  IconExternalLink,
  IconPlayerPlay,
  IconRefresh,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useWork } from './ade-context';
import { IconButton, TextButton } from './buttons';
import { CodeText } from './code-text';
import { formatBytes } from '../practice/api';
import { joinClasses } from './join-classes';
import { MenuButton } from './menu-button';
import {
  parsePreview,
  prettify,
  previewTree,
  toPath,
  visit,
} from './preview-state';
import type { PreviewPage } from './use-preview';

/** 켜 둔 서버의 웹 화면이나 응답을 본다. */
export function PreviewView({ id }: { readonly id: string }) {
  const { attempt, preview, send } = useWork();
  const key = attempt.trial ? null : 'sphinx.studio.preview.' + id;
  const [state, setState] = useState(() =>
    parsePreview(key ? sessionStorage.getItem(key) : null),
  );
  useEffect(() => {
    if (key) sessionStorage.setItem(key, JSON.stringify(state));
  }, [key, state]);
  useEffect(() => {
    send({ type: 'web.action', data: { action: 'preview' } });
  }, [send]);
  const [count, setCount] = useState(0);
  const { ports } = preview;
  const port =
    state.port !== undefined && ports.includes(state.port)
      ? state.port
      : ports.at(0);
  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-(--ade-line) px-2">
        <IconButton
          name="새로 고침"
          disabled={port === undefined}
          onClick={() => setCount(count + 1)}
        >
          <IconRefresh size={16} />
        </IconButton>
        <Address
          key={state.path}
          port={port}
          path={state.path}
          onPort={(next) => setState({ ...state, port: next })}
          onPath={(next) => {
            setState(visit(state, next));
            setCount(count + 1);
          }}
        />
      </div>
      {port === undefined ? (
        <NoServer tree={previewTree(id)} />
      ) : (
        <Page
          key={port}
          port={port}
          path={state.path}
          count={count}
          recent={state.recent}
          onPath={(next) => setState(visit(state, next))}
        />
      )}
    </>
  );
}

interface AddressProps {
  readonly port: number | undefined;
  readonly path: string;
  readonly onPort: (port: number) => void;
  readonly onPath: (path: string) => void;
}

function Address({ port, path, onPort, onPath }: AddressProps) {
  const { ports } = useWork().preview;
  const [text, setText] = useState(path);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onPath(toPath(text));
      }}
      className="flex h-7.5 min-w-0 flex-1 items-center rounded-[8px] bg-(--ade-raise) px-3 font-mono text-(length:--ade-mono) focus-within:outline-2 focus-within:outline-(--ade-blue)"
    >
      {ports.length > 1 && port !== undefined ? (
        <MenuButton
          name="서버 고르기"
          className="inline-flex shrink-0 items-center gap-1 text-(--ade-muted) hover:text-(--ade-ink)"
          entries={ports.map((item) => ({
            label: `localhost:${item}`,
            isOn: item === port,
            onSelect: () => onPort(item),
          }))}
        >
          localhost:{port}
          <IconChevronDown size={13} aria-hidden />
        </MenuButton>
      ) : (
        <span className="shrink-0 text-(--ade-muted)">
          localhost{port !== undefined && ':' + port}
        </span>
      )}
      <input
        aria-label="경로"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={2000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent p-0 [font:inherit] focus-visible:outline-none"
      />
    </form>
  );
}

const center = 'm-auto grid justify-items-center gap-2 p-6 text-center';

/** 서버가 꺼져 있으면 받은 파일에서 찾은 명령을 터미널에서 켠다. */
function NoServer({ tree }: { readonly tree: string }) {
  const { preview, runInTerminal, openTerminal, isBlocked } = useWork();
  const { command: findCommand } = preview;
  const [command, setCommand] = useState<string | null>(null);
  const [isStarted, setIsStarted] = useState(false);
  useEffect(() => {
    let isGone = false;
    findCommand(tree).then(
      (found) => !isGone && setCommand(found),
      () => undefined,
    );
    return () => {
      isGone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree]);
  return (
    <div className={center}>
      <h2 className="text-(length:--ade-title) font-bold text-(--ade-ink)">
        서버가 꺼져 있습니다
      </h2>
      <p role="status" className="text-(--ade-muted)">
        {isStarted
          ? '터미널에서 켜고 있습니다. 켜지면 여기에 나옵니다.'
          : '켜면 여기에서 웹 화면이나 API의 응답을 볼 수 있습니다.'}
      </p>
      <TextButton
        look="solid"
        isLarge
        disabled={isBlocked}
        className={command ? 'font-mono' : undefined}
        onClick={() => {
          if (command) {
            runInTerminal(command, tree);
            setIsStarted(true);
          } else {
            openTerminal();
          }
        }}
      >
        <IconPlayerPlay size={15} aria-hidden />
        {command ?? '터미널 열기'}
      </TextButton>
    </div>
  );
}

interface PageProps {
  readonly port: number;
  readonly path: string;
  /** 새로 고칠 때마다 늘어난다. */
  readonly count: number;
  readonly recent: readonly string[];
  readonly onPath: (path: string) => void;
}

function Page({ port, path, count, recent, onPath }: PageProps) {
  const { read, open } = useWork().preview;
  const [origin, setOrigin] = useState<string | null>(null);
  const [page, setPage] = useState<PreviewPage | string | null>(null);
  // 고르지 않으면 웹 문서는 화면으로, 나머지는 응답으로 보인다.
  const [view, setView] = useState<'page' | 'text' | null>(null);
  useEffect(() => {
    let isGone = false;
    open(port).then(
      (url) => !isGone && setOrigin(url),
      () => undefined,
    );
    return () => {
      isGone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port]);
  useEffect(() => {
    let isGone = false;
    read(port, path).then(
      (next) => !isGone && setPage(next),
      (error: unknown) =>
        !isGone &&
        setPage(
          error instanceof Error ? error.message : '응답을 읽지 못했습니다.',
        ),
    );
    return () => {
      isGone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port, path, count]);
  if (page === null) {
    return (
      <p role="status" className="m-auto p-6 text-(--ade-muted)">
        응답을 기다리고 있습니다
      </p>
    );
  }
  const isDocument = typeof page === 'object' && /html/i.test(page.type);
  const isPage = origin !== null && (view ? view === 'page' : isDocument);
  const url = origin === null ? null : origin + encodeURI(decode(path));
  return (
    <>
      <div className="flex min-h-9.5 shrink-0 flex-wrap items-center gap-x-1 border-b border-(--ade-line) px-2 text-(length:--ade-m) text-(--ade-muted)">
        {origin !== null &&
          (['page', 'text'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={isPage === (kind === 'page')}
              onClick={() => setView(kind)}
              className="h-7 rounded-[8px] px-2.5 hover:bg-(--ade-hover) aria-pressed:bg-(--ade-hover) aria-pressed:text-(--ade-ink)"
            >
              {kind === 'page' ? '화면' : '응답'}
            </button>
          ))}
        {!isPage &&
          recent
            .filter((item) => item !== path)
            .map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onPath(item)}
                className="h-7 max-w-40 truncate rounded-[8px] px-2 font-mono text-(length:--ade-s) hover:bg-(--ade-hover)"
              >
                {item}
              </button>
            ))}
        <span className="flex-1" />
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-7 items-center gap-1.5 rounded-[8px] px-2.5 hover:bg-(--ade-hover)"
          >
            <IconExternalLink size={14} aria-hidden />새 창
          </a>
        )}
      </div>
      {isPage && url ? (
        <iframe
          key={count + path}
          title={`localhost:${port} 화면`}
          src={url}
          // 다른 사이트의 주소라 우리 쿠키와 저장소에 닿지 않는다. 풀이 화면을 다른 곳으로 옮기는 것도 막는다.
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads"
          referrerPolicy="no-referrer"
          className="min-h-0 w-full flex-1 border-0 bg-[#ffffff] [color-scheme:light]"
        />
      ) : typeof page === 'string' ? (
        <p role="alert" className="m-auto p-6 text-(--ade-muted)">
          {page}
        </p>
      ) : (
        <Response page={page} />
      )}
    </>
  );
}

function decode(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

function Response({ page }: { readonly page: PreviewPage }) {
  const isJson = /json/i.test(page.type);
  return (
    <div
      tabIndex={0}
      aria-label="응답"
      className="min-h-0 flex-1 overflow-auto px-4 pt-2.5 pb-6 focus-visible:outline-offset-[-3px]"
    >
      <p
        role="status"
        className="mb-2 flex flex-wrap gap-x-3 text-(length:--ade-m) text-(--ade-muted)"
      >
        <b
          className={joinClasses(
            'font-semibold',
            page.status >= 400 ? 'text-(--ade-del)' : 'text-(--ade-add)',
          )}
        >
          {page.status} {page.statusText}
        </b>
        {page.type && <span>{page.type}</span>}
        <span>{formatBytes(page.size)}</span>
        <span>{page.ms}ms</span>
        {page.location && <span>이동할 주소: {page.location}</span>}
      </p>
      {page.isBinary ? (
        <p className="text-(--ade-muted)">글이 아닌 응답입니다.</p>
      ) : page.text ? (
        <pre className="font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal wrap-anywhere whitespace-pre-wrap">
          <CodeText
            text={prettify(page.text, page.type)}
            language={isJson ? 'json' : 'html'}
          />
        </pre>
      ) : (
        <p className="text-(--ade-muted)">내용이 없는 응답입니다.</p>
      )}
      {page.isCut && (
        <p className="mt-3 text-(length:--ade-m) text-(--ade-muted)">
          내용이 많아 앞부분 1MB만 보입니다.
        </p>
      )}
    </div>
  );
}
