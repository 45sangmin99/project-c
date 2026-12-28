import { AppIcon, Avatar } from '@/components/solver/desktop-art';
import { ArrowLeft, MessageSquareReply } from 'lucide-react';
import { useRef, useState } from 'react';
import { IncomingText, Phrase } from './incoming-text';
import { WINDOW_TIMING } from '@/components/solver/mac-desktop/motion-timing';
import { ChannelTitle } from './window-ui';
import { SLACK_QUESTION, SLACK_REPLY } from './task';

const BRIEF_START = WINDOW_TIMING.settle * 1000;

interface SlackProps {
  readonly pinned: boolean;
  readonly showFiles: boolean;
  readonly showOrca: boolean;
  readonly onPin: () => void;
  readonly name: string;
  readonly receivedAt: string;
  readonly onOpen: () => void;
  readonly onStart: () => void;
  readonly askedAt: string;
  readonly revealBrief: boolean;
  readonly onBriefShown: () => void;
  readonly onAsk: () => void;
}

export function Slack({
  name,
  pinned,
  showFiles,
  showOrca,
  onPin,
  receivedAt,
  onOpen,
  onStart,
  askedAt,
  revealBrief,
  onBriefShown,
  onAsk,
}: SlackProps) {
  const asked = Boolean(askedAt);
  const replyRef = useRef<HTMLDivElement>(null);
  const [alreadyAsked] = useState(asked);
  const elapsedMs = revealBrief ? undefined : 'complete';
  return (
    <>
      <ChannelTitle pinned={pinned} onPin={onPin} />
      <div className="yl-request min-h-0 flex-1 overflow-y-auto">
        <div className="yl-brief flex items-start gap-3 p-5">
          <span className="shrink-0">
            <Avatar size={34} />
          </span>
          <div className="min-w-0 space-y-3">
            <p className="flex items-baseline gap-2">
              <strong>한서윤</strong>
              <span className="text-caption text-muted">
                운영팀 · {receivedAt}
              </span>
            </p>
            <p>
              <Phrase at={BRIEF_START} elapsedMs={elapsedMs}>
                <span className="yl-mention">@{name}</span> 님, 앱에 띄울{' '}
              </Phrase>
              <Phrase at={BRIEF_START + 158} elapsedMs={elapsedMs}>
                <b>여울페이 점검 공지</b>를 작성해 주세요.
              </Phrase>
            </p>
            <p>
              <Phrase at={BRIEF_START + 455} elapsedMs={elapsedMs}>
                점검 일시와 중단되는 기능,{' '}
              </Phrase>
              <Phrase at={BRIEF_START + 663} elapsedMs={elapsedMs}>
                계속 쓸 수 있는 기능을 담아 주세요.{' '}
              </Phrase>
              <Phrase at={BRIEF_START + 963} elapsedMs={elapsedMs}>
                고객용 공지문 한 건을{' '}
              </Phrase>
              <Phrase
                at={BRIEF_START + 1128}
                elapsedMs={elapsedMs}
                onShown={onBriefShown}
              >
                <b>공백 포함 120자 이내</b>로 제출해 주세요.
              </Phrase>
            </p>
            {(showFiles || showOrca) && (
              <div className="flex flex-wrap gap-2">
                {showFiles && (
                  <button
                    className="yl-action label-button inline-flex items-center gap-2 px-3 py-2"
                    onClick={onOpen}
                  >
                    <span className="yl-art w-6">
                      <AppIcon app="files" />
                    </span>
                    프로젝트 열기
                  </button>
                )}
                {showOrca && (
                  <button
                    className="yl-action label-button inline-flex items-center gap-2 px-3 py-2"
                    onClick={onStart}
                  >
                    <span className="yl-art w-5">
                      <AppIcon app="orca" />
                    </span>
                    Orca 열기
                  </button>
                )}
              </div>
            )}
            {pinned && (
              <button
                className="yl-query label-button flex items-center gap-1 text-blue-hover"
                onClick={onPin}
              >
                <ArrowLeft size={16} />
                대화로 돌아가기
              </button>
            )}
            {!asked && !pinned && (
              <button
                className="yl-query text-cell flex items-center gap-1.5 text-left text-blue-hover"
                onClick={() => {
                  onAsk();
                  requestAnimationFrame(() =>
                    replyRef.current?.scrollIntoView({ block: 'nearest' }),
                  );
                }}
              >
                <MessageSquareReply size={16} className="shrink-0" />{' '}
                {SLACK_QUESTION}
              </button>
            )}
          </div>
        </div>
        {asked && !pinned && (
          <div
            className="yl-thread space-y-4 px-5 pb-5"
            ref={replyRef}
            role="status"
          >
            <div className="flex items-start gap-3">
              <Avatar me size={34} />
              <div className="min-w-0 flex-1">
                <b>{name}</b>{' '}
                <span className="text-caption ml-1 text-muted">{askedAt}</span>
                <p>{SLACK_QUESTION}</p>
              </div>
            </div>
            <div
              className={`flex items-start gap-3 ${alreadyAsked ? '' : 'yl-slack-reply'}`}
            >
              <Avatar size={34} />
              <div className="min-w-0 flex-1">
                <b>한서윤</b>{' '}
                <span className="text-caption ml-1 text-muted">{askedAt}</span>
                <IncomingText
                  text={SLACK_REPLY}
                  delayMs={420}
                  instant={alreadyAsked}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
