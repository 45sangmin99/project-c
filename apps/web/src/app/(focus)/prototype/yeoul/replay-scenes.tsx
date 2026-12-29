import { ArrowUp, Check, FileText, Paperclip } from 'lucide-react';
import {
  ChannelTitle,
  ChatTitle,
  AttachmentName,
  PaperIcon,
} from './window-ui';
import { FileColumns, FileContents } from './materials';
import { Avatar } from '@/components/solver/desktop-art';
import { Artwork } from './chrome';
import { IncomingText, Phrase } from './incoming-text';
import { CAMERA_TIMES } from './replay-camera';
import { WINDOW_TIMING } from '@/components/solver/mac-desktop/motion-timing';
import {
  FILES,
  MATERIALS,
  SLACK_QUESTION,
  SLACK_REPLY,
  type Turn,
} from './task';
import {
  AFTER,
  BEFORE,
  DATE,
  EXAMPLE_TURNS,
  SAMPLE_DRAFT,
  STEPS,
} from './example';

interface SceneProps {
  readonly time: number;
  readonly reduced: boolean;
}

function typed(text: string, elapsed: number, reduced: boolean) {
  if (elapsed < 0) {
    return '';
  }
  return reduced ? text : text.slice(0, Math.floor(elapsed * 18));
}

export function Team({
  name,
  time,
  reduced,
}: SceneProps & { readonly name: string }) {
  const introEnd = CAMERA_TIMES[1] + WINDOW_TIMING.settle;
  const elapsedMs = reduced ? 'complete' : (time - introEnd) * 1000;
  const replyAt = 3.35;
  return (
    <div className="yl-demo-body yl-demo-slack space-y-5">
      <ChannelTitle />
      <div className="flex items-start gap-3">
        <Avatar size={34} />
        <div className="min-w-0 flex-1 space-y-1">
          <b>한서윤</b>{' '}
          <span className="yl-demo-time text-caption text-muted">
            오전 10:24
          </span>
          <p>
            <Phrase at={0} elapsedMs={elapsedMs}>
              <span className="yl-mention">@{name}</span> 님, 고객용{' '}
            </Phrase>
            <Phrase at={140} elapsedMs={elapsedMs}>
              <b>여울페이 점검 공지</b>를{' '}
            </Phrase>
            <Phrase at={298} elapsedMs={elapsedMs}>
              공백 포함 120자 이내로 작성해 주세요.
            </Phrase>
          </p>
        </div>
      </div>
      {time >= 1.8 && (
        <div className="yl-demo-line flex items-start gap-3">
          <Avatar size={34} me />
          <div className="min-w-0 flex-1 space-y-1">
            <b>{name}</b>{' '}
            <span className="yl-demo-time text-caption text-muted">
              오전 10:25
            </span>
            <p>{typed(SLACK_QUESTION, time - 1.8, reduced)}</p>
          </div>
        </div>
      )}
      {time >= replyAt && (
        <div className="yl-demo-line flex items-start gap-3">
          <Avatar size={34} />
          <div className="min-w-0 flex-1 space-y-1">
            <b>한서윤</b>{' '}
            <span className="yl-demo-time text-caption text-muted">
              오전 10:26
            </span>
            <IncomingText
              text={SLACK_REPLY}
              elapsedMs={(time - replyAt) * 1000}
              instant={reduced}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export const PREVIEW_AT = STEPS[1].at + 1.35;

export function Source({ time }: { readonly time: number }) {
  const elapsed = time - STEPS[1].at;
  if (time < PREVIEW_AT) {
    return (
      <div className="yl-file-list">
        <FileColumns />
        {MATERIALS.map((id) => {
          const selected = elapsed > 0.6 && id === 'schedule';
          return (
            <div
              key={id}
              className="yl-row flex items-center gap-2 pl-2"
              data-attached={selected}
            >
              <PaperIcon />
              <b>{FILES[id].name}</b>
              <span className="yl-owner text-caption ml-auto text-muted">
                {FILES[id].owner}
              </span>
              <Paperclip className="mx-3 shrink-0 text-blue-hover" size={16} />
            </div>
          );
        })}
      </div>
    );
  }
  const attached = elapsed >= 5.2;
  return (
    <div className="yl-demo-body yl-demo-line">
      <div className="yl-file-toolbar flex flex-wrap items-center justify-between gap-2">
        <b className="flex items-center gap-2">
          <PaperIcon />
          {FILES.schedule.name}
        </b>
        <span
          data-clicked={elapsed > 5 && !attached}
          className={`yl-demo-action label-button flex items-center gap-1.5 ${attached ? 'text-pass-ink' : 'text-blue-hover'}`}
        >
          {attached ? <Check size={16} /> : <Paperclip size={16} />}
          {attached ? 'RAON에 첨부됨' : 'RAON에 첨부'}
        </span>
      </div>
      <FileContents
        id="schedule"
        highlight={{ text: DATE, lit: elapsed >= 2.1 }}
      />
    </div>
  );
}

function Reply({
  text,
  elapsedMs,
}: {
  readonly text: string;
  readonly elapsedMs?: number;
}) {
  return (
    <div className="yl-demo-line space-y-2">
      <div className="flex items-center gap-2">
        <span className="yl-art size-6">
          <Artwork app="orca" />
        </span>
        <b>RAON</b>
      </div>
      <IncomingText
        text={text}
        elapsedMs={elapsedMs}
        instant={elapsedMs === undefined}
      />
    </div>
  );
}

function Question({ turn }: { readonly turn: Turn }) {
  return (
    <div className="yl-demo-line ml-auto flex flex-col items-end gap-2">
      {turn.files.map((file) => (
        <AttachmentName key={file} id={file} />
      ))}
      <p className="yl-question px-4 py-3">{turn.question}</p>
    </div>
  );
}

export function Conversation({ time, reduced }: SceneProps) {
  const next = time >= STEPS[3].at;
  const elapsed = time - (next ? STEPS[3] : STEPS[2]).at;
  const turn = EXAMPLE_TURNS[next ? 1 : 0];
  const text = typed(turn.question, elapsed - 0.25, reduced);
  const sendAt = next ? 2.25 : 2.8;
  const replyAt = sendAt + 0.35;
  const applied = elapsed >= 6.1;
  return (
    <div className="yl-demo-body yl-demo-chat flex min-h-full flex-col gap-5">
      <ChatTitle count={time >= STEPS[2].at - 0.06 ? 1 : 0} />
      {elapsed < sendAt ? (
        <>
          {next ? (
            <Reply text={EXAMPLE_TURNS[0].answer} />
          ) : (
            <div className="yl-demo-brief grid flex-1 place-content-center justify-items-center gap-3">
              <span className="yl-art size-12">
                <Artwork app="orca" />
              </span>
              <span className="text-body">
                {time >= STEPS[2].at - 0.06
                  ? '첨부한 자료를 바탕으로 첫 질문을 보내세요.'
                  : '자료를 첨부하고 첫 질문을 보내세요.'}
              </span>
            </div>
          )}
          <div className="yl-composer mt-auto space-y-2 p-4" data-focus="true">
            {!next && time >= STEPS[2].at - 0.06 && (
              <span className="text-cell flex items-center gap-1 text-body">
                <Paperclip size={16} />
                {FILES.schedule.name}
              </span>
            )}
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                {text}
                <span className="yl-insertion" />
              </span>
              <span
                data-clicked={elapsed > sendAt - 0.2}
                className={`yl-demo-action grid size-8 shrink-0 place-items-center rounded-round text-on-fill ${text ? 'bg-blue-hover' : 'bg-muted opacity-60'}`}
              >
                <ArrowUp size={20} />
              </span>
            </div>
          </div>
        </>
      ) : (
        <>
          <Question turn={turn} />
          {elapsed >= replyAt && (
            <Reply
              text={turn.answer}
              elapsedMs={reduced ? undefined : (elapsed - replyAt) * 1000}
            />
          )}
          {next && elapsed >= 4.5 && (
            <span
              className="yl-demo-line yl-demo-action yl-action label-button inline-flex items-center gap-2 self-start px-3 py-2"
              data-clicked={elapsed >= 5.9 && !applied}
            >
              {applied ? <Check size={16} /> : <FileText size={16} />}
              {applied ? '공지문에 적용됨' : '공지문에 적용'}
            </span>
          )}
        </>
      )}
    </div>
  );
}

export function Transcript() {
  return (
    <div className="yl-demo-body yl-demo-chat flex flex-col gap-3">
      <ChatTitle count={1} />
      {EXAMPLE_TURNS.map((turn) => (
        <div key={turn.question} className="yl-demo-turn flex flex-col gap-2">
          <Question turn={turn} />
          <Reply text={turn.answer} />
        </div>
      ))}
    </div>
  );
}

export function Changes({ time }: { readonly time: number }) {
  const elapsed = time - STEPS[4].at;
  const submitted = elapsed >= 4.95;
  return (
    <div className="yl-demo-body yl-demo-draft flex min-h-full flex-col gap-4">
      <div className="yl-file-toolbar flex flex-wrap items-center justify-between gap-2">
        <b className="flex items-center gap-2">
          <FileText size={18} />
          {FILES.draft.name}
        </b>
        <span className="text-cell text-body">
          {elapsed < 0 ? null : elapsed < 3.6 ? '수정 내역' : '최종 공지문'}
        </span>
      </div>
      {elapsed < 0 ? (
        <p className="text-muted">고객에게 보낼 공지를 작성하세요.</p>
      ) : elapsed < 3.6 ? (
        <>
          <p>{DATE}</p>
          <div className="space-y-2">
            <del
              className="yl-removed flex gap-2 rounded-panel p-3 no-underline"
              data-removed={elapsed >= 1.05}
            >
              <span aria-hidden="true">−</span>
              <span>{BEFORE}</span>
            </del>
            {elapsed >= 1.85 && (
              <ins className="yl-demo-line flex gap-2 rounded-panel bg-pass-bg p-3 text-pass-ink no-underline">
                <span aria-hidden="true">+</span>
                {AFTER}
              </ins>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="yl-demo-line">{SAMPLE_DRAFT}</p>
          <div className="yl-demo-line text-cell mt-auto flex flex-wrap items-center justify-between gap-2 text-body">
            {SAMPLE_DRAFT.length} / 120자
            <span
              data-clicked={elapsed >= 4.72 && !submitted}
              className={`yl-demo-action label-button flex items-center gap-1.5 ${submitted ? 'text-pass-ink' : 'yl-primary px-3 py-2'}`}
            >
              {submitted ? (
                <>
                  <Check size={16} />
                  제출 완료
                </>
              ) : (
                '제출하기'
              )}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
