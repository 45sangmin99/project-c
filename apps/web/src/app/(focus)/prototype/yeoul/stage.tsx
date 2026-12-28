import { useRef, useState, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { useWindows } from '@/components/solver/mac-desktop/use-windows';
import { APPS, Chrome, Notification, ExampleOffer, type App } from './chrome';
import { AppFrame } from './app-frame';
import { Slack } from './slack';
import { Assistant } from './assistant';
import { Editor, Review } from './editor';
import { Materials, type MaterialId } from './materials';
import { Replay } from './replay';
import type { FileId } from './task';
import { captureWindows, type SavedWindow } from './camera';
import { evaluate, type Finding } from './evaluate';
import { Results } from './results';
import { useGenie } from '@/components/solver/mac-desktop/use-genie';
import { useSlackArrival } from './tour';
import { hasExampleApps, tileStack, tileWindows } from './workspace';
import { useConversation } from './use-conversation';
import type { NavigationTarget } from './window-ui';
import { useCompact } from '@/components/solver/mac-desktop/use-compact';

export function Stage({
  name,
  reduced,
}: {
  readonly name: string;
  readonly reduced: boolean;
}) {
  const windows = useWindows();
  const compact = useCompact();
  const [tiles, setTiles] = useState<{ focus?: App; zoomed?: boolean } | null>(
    null,
  );
  const tiled = tiles !== null && !compact;
  const stack = tiles ? tileStack(windows.stack, tiles.focus) : windows.stack;
  const active = windows.hidden ? undefined : stack.at(-1);
  const maximized =
    !!active && (tiled ? !!tiles.zoomed : windows.maximized.includes(active));
  const slots = tiled ? tileWindows(stack) : {};
  const [pinned, setPinned] = useState(false);
  const { scene, receivedAt, openSlack } = useSlackArrival(reduced);
  const {
    question,
    setQuestion,
    attached,
    setAttached,
    picking,
    setPicking,
    turns,
    send,
  } = useConversation();
  const areaRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<MaterialId | null>(null);
  const [dragged, setDragged] = useState<FileId | null>(null);
  const [draft, setDraft] = useState('');
  const [previous, setPrevious] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const [opened, setOpened] = useState<FileId[]>([]);
  const [result, setResult] = useState<{
    findings: Finding[];
    windows: SavedWindow[];
  } | null>(null);
  const genie = useGenie(areaRef, reduced, stack, windows.hidden);
  const ready = scene === 'live' && hasExampleApps(stack);
  const hasExample = hasExampleApps([...stack, ...windows.minimized]);

  const composerRef = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);
  const offer = ready && !dismissed;
  const [watching, setWatching] = useState(false);
  const [echo, setEcho] = useState(false);
  const [askedAt, setAskedAt] = useState('');
  const [briefShown, setBriefShown] = useState(false);
  const exampleRef = useRef<HTMLButtonElement>(null);

  function watch() {
    setPicking(false);
    setDismissed(true);
    setWatching(true);
  }

  function resume(completed: boolean) {
    setWatching(false);
    const fresh = !question && !turns.length && !attached.length && !draft;
    if (completed && fresh) {
      open('orca');
      setEcho(true);
    }
    requestAnimationFrame(() => {
      const target = completed && fresh ? composerRef : exampleRef;
      target.current?.focus({ preventScroll: true });
    });
  }

  function toggleTiles() {
    setPicking(false);
    setTiles((current) => (current ? null : {}));
  }

  function zoom(app: App) {
    if (tiled) {
      setTiles({ focus: app, zoomed: !maximized });
    } else {
      open(app);
      windows.maximize(app);
    }
  }

  function selectFile(id: MaterialId | null) {
    setFile(id);
    if (id && !opened.includes(id)) {
      setOpened([...opened, id]);
    }
  }

  function navigate(target: NavigationTarget) {
    switch (target) {
      case 'schedule':
      case 'scope':
        selectFile(target);
        break;
      case 'pin':
        setPinned(true);
        break;
      case 'attach':
        setPicking(true);
        break;
      case 'files':
        selectFile(null);
        open('files');
        break;
      case 'slack':
        setPinned(false);
        open('slack');
        break;
      case 'orca':
      case 'vsc':
        openFromDock(target);
        break;
    }
  }

  function selectedLink(app: App): NavigationTarget {
    if (app === 'slack' && pinned) {
      return 'pin';
    }
    if (app === 'files' && file) {
      return file;
    }
    if (app === 'orca' && picking) {
      return 'attach';
    }
    return app;
  }

  function attach(id: FileId) {
    setEcho(false);
    setAttached((current) =>
      current.includes(id) ? current : [...current, id],
    );
    open('orca');
  }
  function edit() {
    setReview(false);
    open('vsc');
  }
  function open(app: App) {
    if (app === 'slack') {
      openSlack();
    }
    if (app !== 'orca') {
      setPicking(false);
    }
    if (tiles) {
      setTiles({ focus: app });
      if (!windows.hidden && windows.stack.includes(app)) {
        return;
      }
    } else {
      for (const other of windows.maximized) {
        if (other !== app) {
          windows.maximize(other);
        }
      }
    }
    windows.open(app);
  }
  function openFromDock(app: App) {
    open(app);
    requestAnimationFrame(() => {
      const frame = areaRef.current?.querySelector<HTMLElement>(
        `[data-window="${app}"][data-active="true"]`,
      );
      if (!frame || frame.closest('[inert]')) return;
      // 탭으로 열었을 때 화면 키보드가 작업 영역을 가리지 않게 한다.
      const input = matchMedia('(pointer: fine)').matches
        ? frame.querySelector('textarea')
        : null;
      (input ?? frame).focus({ preventScroll: true });
    });
  }
  function close(app: App, minimize: boolean) {
    if (tiles?.focus === app) {
      setTiles({});
    }
    if (app === 'orca') setPicking(false);
    genie.close(app);
    windows.close(app, minimize);
  }
  function showReview() {
    setPicking(false);
    setReview(true);
  }

  if (result)
    return (
      <Results
        reduced={reduced}
        findings={result.findings}
        windows={result.windows}
      />
    );

  const contents: Record<App, ReactNode> = {
    slack: (
      <Slack
        name={name}
        receivedAt={receivedAt}
        pinned={pinned}
        onPin={() => setPinned(!pinned)}
        showFiles={
          !windows.stack.includes('files') || (active === 'slack' && maximized)
        }
        showOrca={
          !windows.stack.includes('orca') || (active === 'slack' && maximized)
        }
        askedAt={askedAt}
        revealBrief={!briefShown && !reduced}
        onBriefShown={() => setBriefShown(true)}
        onAsk={() =>
          setAskedAt(
            new Date().toLocaleTimeString('ko-KR', {
              hour: 'numeric',
              minute: '2-digit',
            }),
          )
        }
        onStart={() => {
          open('orca');
          requestAnimationFrame(() =>
            composerRef.current
              ?.querySelector('textarea')
              ?.focus({ preventScroll: true }),
          );
        }}
        onOpen={() => {
          setFile(null);
          open('files');
        }}
      />
    ),
    files: (
      <Materials
        current={file}
        onSelect={selectFile}
        attached={attached}
        onAttach={attach}
        onDrag={setDragged}
      />
    ),
    orca: (
      <Assistant
        composerRef={composerRef}
        prompt={question}
        echo={echo}
        onClearEcho={() => setEcho(false)}
        files={attached}
        turns={turns}
        dropping={!!dragged}
        onDrop={() => {
          if (dragged) {
            attach(dragged);
            setDragged(null);
          }
        }}
        drafting={Boolean(draft.trim())}
        picking={picking}
        onPick={setPicking}
        onPrompt={setQuestion}
        onToggle={(id) =>
          setAttached((current) =>
            current.includes(id)
              ? current.filter((v) => id !== v)
              : [...current, id],
          )
        }
        onSend={() => {
          if (offer) {
            setDismissed(true);
          }
          send(question, attached, draft);
        }}
        onUse={(text) => {
          setPrevious(draft);
          setDraft(text);
          edit();
        }}
      />
    ),
    vsc: (
      <Editor
        draft={draft}
        canUndo={previous !== null}
        onChange={setDraft}
        onAttach={() => attach('draft')}
        onUndo={() => {
          if (previous !== null) setDraft(previous);
          setPrevious(null);
        }}
        onReview={showReview}
      />
    ),
  };

  return (
    <>
      <div
        inert={watching}
        className="absolute inset-0"
        data-alert={scene === 'notify' || offer}
      >
        <div aria-live="polite">
          <AnimatePresence>
            {scene === 'notify' && (
              <Notification
                key="slack"
                name={name}
                reduced={reduced}
                onOpen={() => open('slack')}
              />
            )}
            {offer && !windows.hidden && (
              <ExampleOffer
                key="example"
                reduced={reduced}
                onWatch={watch}
                onDismiss={() => setDismissed(true)}
              />
            )}
          </AnimatePresence>
        </div>
        <Chrome
          reduced={reduced}
          hidden={windows.hidden}
          stack={stack}
          tiled={tiled}
          onTile={compact ? undefined : toggleTiles}
          minimized={windows.minimized}
          onDesktop={() => {
            if (!windows.hidden) {
              genie.hide();
            }
            windows.showDesktop();
          }}
          onOpen={openFromDock}
          onMinimize={(app) => close(app, true)}
          onReview={showReview}
          exampleRef={exampleRef}
          onWatch={dismissed && hasExample ? watch : undefined}
          canWatch={ready && !windows.hidden}
        />
        <div
          className="yl-area absolute"
          ref={areaRef}
          data-layout={compact ? 'compact' : tiled ? 'tiled' : 'free'}
          data-count={stack.length}
          data-file-list={slots.files === 'bottom-left' && !file}
          inert={windows.hidden}
          style={{ visibility: windows.hidden ? 'hidden' : undefined }}
        >
          {APPS.map((app) => {
            const layer = stack.indexOf(app);
            if (layer < 0 && !windows.minimized.includes(app)) {
              return null;
            }
            return (
              <AppFrame
                key={app}
                area={areaRef}
                saved={windows.positions[app]}
                onPlace={(bounds) => windows.place(app, bounds)}
                app={app}
                name={name}
                compact={compact}
                selected={selectedLink(app)}
                tile={slots[app]}
                onNavigate={navigate}
                layer={maximized && active !== app ? -1 : layer}
                active={active === app}
                enlarged={maximized && active === app}
                reduced={reduced}
                onClose={(minimize) => close(app, minimize)}
                onFocus={() => {
                  if (active !== app) {
                    open(app);
                  }
                }}
                onZoom={() => zoom(app)}
              >
                {contents[app]}
              </AppFrame>
            );
          })}
        </div>
      </div>
      {watching && <Replay name={name} reduced={reduced} onFinish={resume} />}
      <Review
        draft={draft}
        open={review}
        onEdit={edit}
        onClose={() => setReview(false)}
        onSubmit={() => {
          setReview(false);
          setResult({
            windows: captureWindows(areaRef.current, APPS),
            findings: evaluate({ draft, turns, opened }),
          });
        }}
      />
    </>
  );
}
