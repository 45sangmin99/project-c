import type { RefObject } from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import { ChevronRight, PanelsTopLeft, X } from 'lucide-react';
import { DockItem } from '@/components/solver/mac-desktop/dock-item';
import { Dock, type DockProps } from '@/components/solver/mac-desktop/dock';
import { APPS, type App } from './workspace';
import { WINDOW_TIMING } from '@/components/solver/mac-desktop/motion-timing';
import { AppIcon } from '@/components/solver/desktop-art';
import { APP_NAMES } from '@/components/solver/windows';

export { APPS, type App };
export const TITLES = {
  slack: 'Slack',
  files: 'Finder',
  orca: APP_NAMES.orca,
  vsc: '공지문',
};
const HINTS = {
  slack: '업무 요청 확인',
  files: '자료 열기',
  orca: 'AI에게 질문하기',
  vsc: '결과물 작성',
};

export function Artwork({ app }: { readonly app: App }) {
  if (app === 'vsc') {
    return (
      <Image
        src="/yeoul/notice.svg"
        width={56}
        height={56}
        alt=""
        unoptimized
        draggable={false}
      />
    );
  }
  return <AppIcon app={app} />;
}

interface ChromeProps extends Omit<
  DockProps<App>,
  'apps' | 'titles' | 'artwork'
> {
  readonly onWatch?: () => void;
  readonly canWatch: boolean;
  readonly exampleRef: RefObject<HTMLButtonElement | null>;
}

export function Chrome({
  onWatch,
  canWatch,
  exampleRef,
  ...props
}: ChromeProps) {
  return (
    <Dock
      {...props}
      apps={APPS}
      titles={TITLES}
      hints={HINTS}
      artwork={(app) => <Artwork app={app} />}
      extraTool={(motionProps) =>
        onWatch && (
          <DockItem
            {...motionProps}
            buttonRef={exampleRef}
            disabled={!canWatch}
            label="예시 문제풀이 보기"
            shortLabel="예시"
            onClick={onWatch}
          >
            <span className="yl-example-icon grid size-full place-items-center text-on-fill">
              <PanelsTopLeft className="size-1/2" />
            </span>
          </DockItem>
        )
      }
    />
  );
}

export function Notification({
  name,
  reduced,
  onOpen,
}: {
  readonly name: string;
  readonly reduced: boolean;
  readonly onOpen: () => void;
}) {
  const message = name + ' 님, 점검 공지 작성을 부탁드려요.';
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      aria-label="한서윤의 Slack 업무 요청 열기"
      aria-description={message}
      className="yl-alert yl-bubble yl-slack-alert absolute z-30 flex items-center gap-3 p-4 text-left"
      initial={{ x: reduced ? 0 : '110%', opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{
        x: reduced ? 0 : '95%',
        opacity: 0,
        transition: { duration: 0.22 },
      }}
      transition={
        reduced
          ? { duration: 0.12 }
          : { type: 'spring', duration: 0.56, bounce: 0.12 }
      }
    >
      <span className="yl-art size-11 shrink-0">
        <Artwork app="slack" />
      </span>
      <span className="flex-1">
        <span className="flex items-baseline gap-2">
          <strong>한서윤 · Slack</strong>
          <span className="text-caption ml-auto text-muted">지금</span>
        </span>
        <span className="text-cell">{message}</span>
      </span>
      <ChevronRight className="shrink-0 text-muted" size={18} />
    </motion.button>
  );
}

export function ExampleOffer({
  reduced,
  onWatch,
  onDismiss,
}: {
  readonly reduced: boolean;
  readonly onWatch: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <motion.aside
      aria-label="예시 문제풀이"
      className="yl-alert yl-offer yl-bubble absolute z-30 flex items-center"
      initial={{ x: reduced ? 0 : '110%', opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{
        x: reduced ? 0 : '110%',
        opacity: 0,
        transition: { duration: 0.18 },
      }}
      transition={
        reduced
          ? { duration: 0.12 }
          : {
              type: 'spring',
              visualDuration: 0.4,
              bounce: 0.08,
              delay: WINDOW_TIMING.open + WINDOW_TIMING.settle,
            }
      }
    >
      <button
        onClick={onWatch}
        className="flex min-w-0 flex-1 items-center gap-3 p-3 pr-0 text-left"
      >
        <span className="yl-example-icon grid size-11 shrink-0 place-items-center text-on-fill">
          <PanelsTopLeft size={24} />
        </span>
        <span>
          <strong className="block">예시 문제풀이 보기</strong>
          <span className="text-cell text-body">
            자료 확인부터 공지문 수정까지
          </span>
        </span>
      </button>
      <button
        aria-label="예시 알림 닫기"
        onClick={onDismiss}
        className="yl-subtle mr-2 grid size-icon-button shrink-0 place-items-center rounded-round text-body"
      >
        <X size={16} />
      </button>
    </motion.aside>
  );
}
