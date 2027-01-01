'use client';

import { IconChevronRight, IconFlag, IconHeart } from '@tabler/icons-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AttemptStatus, type AttemptState } from '../attempt/attempt-status';
import { Avatar } from '../ui/avatar';
import { MemberOnly } from '../account/guest-view';
import { Button } from '../ui/button';
import { TextArea } from '../ui/fields';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import { HiddenNotice } from './hidden-notice';
import type { PostDetails, PostReply } from './post';

const COLLAPSED_REPLY_COUNT = 4;

interface PostViewProps {
  readonly post: PostDetails;
  /** 글의 문제를 내가 어디까지 풀었는지. 관련 문제가 없으면 null이다. */
  readonly attemptState: AttemptState | null;
  /** 답글을 쓰는 사람의 이름 */
  readonly viewerName: string;
}

// 좋아요, 신고, 답글 API가 생기기 전까지는 화면을 벗어나면 사라진다.
export function PostView({ post, attemptState, viewerName }: PostViewProps) {
  const [isLiked, setIsLiked] = useState(false);
  const [isReported, setIsReported] = useState(false);
  const [newReplies, setNewReplies] = useState<readonly PostReply[]>([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const { problem } = post;
  const isHidden = post.preview === null;

  const visibleReplies = isExpanded
    ? post.replies
    : post.replies.slice(0, COLLAPSED_REPLY_COUNT);
  const remainingCount = post.replies.length - visibleReplies.length;

  function addReply(text: string): void {
    setNewReplies([
      ...newReplies,
      {
        id: crypto.randomUUID(),
        author: viewerName,
        postedAt: '방금 전',
        text,
      },
    ]);
  }

  return (
    <article className="mx-auto max-w-[700px]">
      <p className="label-button font-semibold text-blue-hover">
        {post.company && `${post.company} · `}
        {post.category}
      </p>
      <h2 className="mt-2 mb-4 text-[1.875rem] leading-[1.35] font-[750] tracking-[-0.035em] max-md:text-[1.5rem]">
        {post.title}
      </h2>
      <Byline author={post.author} postedAt={post.postedAt} size={32} />
      {problem && (
        <Link
          href={`/problems/${problem.id}`}
          className="group mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-control bg-soft px-5 py-4 hover:bg-(--sand) max-md:px-4"
        >
          <span>
            <span className="text-caption mb-0.5 block text-muted">
              관련 문제
            </span>
            <strong className="font-semibold text-ink group-hover:text-blue-hover">
              {problem.title}
            </strong>
          </span>
          <span className="flex items-center gap-1.5">
            {attemptState && <AttemptStatus state={attemptState} />}
            <Icon icon={IconChevronRight} size={16} />
          </span>
        </Link>
      )}
      <div className="text-post mt-7 grid gap-4 text-ink">
        {isHidden && problem ? (
          <HiddenNotice
            target="글"
            problemId={problem.id}
            attemptState={attemptState ?? 'not-started'}
          />
        ) : (
          post.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)
        )}
      </div>
      {!isHidden && (
        <>
          <MemberOnly>
            <div className="mt-[26px] flex flex-wrap gap-2">
              <Button
                size="small"
                variant={isLiked ? 'subtle' : 'secondary'}
                aria-pressed={isLiked}
                onClick={() => setIsLiked(!isLiked)}
              >
                <Icon icon={IconHeart} size={16} />
                좋아요 {post.likeCount + (isLiked ? 1 : 0)}
              </Button>
              <Button
                size="small"
                disabled={isReported}
                onClick={() => setIsReported(true)}
              >
                <Icon icon={IconFlag} size={16} />
                {isReported ? '신고했어요' : '숨은 조건 신고'}
              </Button>
            </div>
          </MemberOnly>
          <section className="mt-11" aria-labelledby="replies-title">
            <h3
              id="replies-title"
              className="title-section border-b border-line pb-3.5"
            >
              답글 {post.replies.length + newReplies.length}
            </h3>
            <ul className="divide-y divide-line-row border-b border-line-row">
              {visibleReplies.map((reply) => (
                <Reply
                  key={reply.id}
                  reply={reply}
                  problemId={problem?.id ?? null}
                  attemptState={attemptState ?? 'not-started'}
                />
              ))}
            </ul>
            {remainingCount > 0 && (
              <div className="py-4">
                <Button size="small" onClick={() => setIsExpanded(true)}>
                  답글 {remainingCount}개 더 보기
                </Button>
              </div>
            )}
            {newReplies.length > 0 && (
              <ul className="divide-y divide-line-row border-b border-line-row">
                {newReplies.map((reply) => (
                  <Reply
                    key={reply.id}
                    reply={reply}
                    problemId={null}
                    attemptState="not-started"
                  />
                ))}
              </ul>
            )}
            <MemberOnly>
              <ReplyForm hasProblem={problem !== null} onSubmit={addReply} />
            </MemberOnly>
          </section>
        </>
      )}
    </article>
  );
}

interface BylineProps {
  readonly author: string;
  readonly postedAt: string;
  readonly size: number;
}

function Byline({ author, postedAt, size }: BylineProps) {
  return (
    <div className="flex items-center gap-2.5">
      <Avatar name={author} size={size} />
      <MetaLine>
        <strong className="font-semibold text-ink">{author}</strong>
        <span>{postedAt}</span>
      </MetaLine>
    </div>
  );
}

interface ReplyProps {
  readonly reply: PostReply;
  readonly problemId: string | null;
  readonly attemptState: AttemptState;
}

function Reply({ reply, problemId, attemptState }: ReplyProps) {
  return (
    <li className="py-5">
      <Byline author={reply.author} postedAt={reply.postedAt} size={26} />
      {reply.text === null && problemId !== null ? (
        <div className="mt-3">
          <HiddenNotice
            target="답글"
            problemId={problemId}
            attemptState={attemptState}
          />
        </div>
      ) : (
        <p className="text-reading mt-2 whitespace-pre-wrap text-ink">
          {reply.text}
        </p>
      )}
    </li>
  );
}

interface ReplyFormProps {
  /** 관련 문제가 없는 글에는 숨은 조건도 없다. */
  readonly hasProblem: boolean;
  readonly onSubmit: (text: string) => void;
}

function ReplyForm({ hasProblem, onSubmit }: ReplyFormProps) {
  const [text, setText] = useState('');

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const reply = text.trim();
    if (reply === '') {
      return;
    }
    onSubmit(reply);
    setText('');
    event.currentTarget.reset();
  }

  return (
    <form onSubmit={submit} className="mt-7">
      <label htmlFor="reply" className="label-field mb-2 block text-ink">
        답글 쓰기
      </label>
      <TextArea
        id="reply"
        name="text"
        rows={4}
        maxLength={1000}
        placeholder="직접 물어본 질문과 그때 알게 된 것을 함께 적으면 도움이 됩니다."
        value={text}
        onChange={(event) => setText(event.target.value)}
        required
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        {hasProblem ? (
          <label className="text-cell flex items-start gap-[9px]">
            <input type="checkbox" name="hasHiddenCondition" />
            <span>
              <span className="font-medium text-ink">
                숨은 조건이 들어 있어요
              </span>
              <br />이 문제를 제출한 사람에게만 보입니다.
            </span>
          </label>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={!text.trim()}>
          답글 등록
        </Button>
      </div>
    </form>
  );
}
