import {
  IconChevronRight,
  IconLock,
  IconSpeakerphone,
  IconBuilding,
} from '@tabler/icons-react';
import Link from 'next/link';
import { Icon } from '../ui/icon';
import type { Section } from './board';
import { HiringPanel } from './hiring-panel';
import { COMPANIES, type PostSummary } from './post';

interface BoardHighlightsProps {
  readonly isRail: boolean;
  readonly posts: readonly PostSummary[];
  readonly notices: readonly PostSummary[];
  readonly section: Section;
  readonly onSelect: (section: Section) => void;
}

export function BoardHighlights({
  isRail,
  posts,
  notices,
  section,
  onSelect,
}: BoardHighlightsProps) {
  return (
    <div
      className={
        isRail
          ? 'grid min-w-0 items-start gap-5 md:grid-cols-2 min-[1180px]:grid-cols-1'
          : 'grid min-w-0 items-start gap-5 md:grid-cols-2'
      }
    >
      <section className="min-w-0 rounded-panel border border-line bg-(--paper) p-5 shadow-(--panel-shadow) max-md:p-4">
        <h2 className="title-section">
          <button
            type="button"
            className="flex min-h-8 w-full items-center justify-between hover:text-blue-hover"
            onClick={() => onSelect('공지사항')}
          >
            <span className="flex items-center gap-2">
              <Icon
                icon={IconSpeakerphone}
                size={19}
                className="text-(--accent)"
              />{' '}
              Sphinx 공지
            </span>
            <Icon icon={IconChevronRight} className="text-muted" size={17} />
          </button>
        </h2>
        <ol className="mt-3 grid gap-3">
          {notices.slice(0, 5).map((post, index) => (
            <li key={post.id} className="flex items-center gap-2">
              <strong className="shrink-0 text-caption font-semibold text-(--accent-ink) tabular-nums">
                {String(index + 1).padStart(2, '0')}
              </strong>
              <PostLink post={post} />
            </li>
          ))}
        </ol>
      </section>
      <div className="grid min-w-0 content-start gap-5">
        <section className="min-w-0 rounded-panel border border-line bg-surface p-5 shadow-(--panel-shadow) max-md:p-4">
          <h2 className="title-section flex min-h-8 items-center gap-2">
            <Icon icon={IconBuilding} size={19} className="text-(--accent)" />{' '}
            기업별 최신 글
          </h2>
          <ul className="mt-1 grid divide-y divide-line-row">
            {COMPANIES.map((name) => {
              // 목록은 최신순이므로 기업마다 처음 만나는 글을 보여 준다.
              const latest = posts.find((post) => post.company === name);
              return (
                <li
                  key={name}
                  className="grid min-w-0 grid-cols-1 gap-1 py-3 last:pb-0"
                >
                  <button
                    type="button"
                    aria-pressed={section === name}
                    onClick={() => onSelect(name)}
                    className="flex items-center justify-between gap-1 text-left text-sm font-semibold text-ink hover:text-(--accent-ink) aria-pressed:text-(--accent-ink)"
                  >
                    {name}
                    <Icon
                      icon={IconChevronRight}
                      className="text-muted"
                      size={16}
                    />
                  </button>
                  {latest ? (
                    <PostLink post={latest} />
                  ) : (
                    <span className="text-cell text-muted">
                      아직 등록된 글이 없어요.
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <HiringPanel />
      </div>
    </div>
  );
}

function PostLink({ post }: { readonly post: PostSummary }) {
  return (
    <Link
      href={`/community/${post.id}`}
      title={post.title}
      className="flex min-w-0 items-center gap-1 text-sm text-body hover:text-(--accent-ink)"
    >
      <span className="truncate">{post.title}</span>
      {post.preview === null && (
        <>
          <Icon icon={IconLock} className="text-muted" size={14} />
          <span className="visually-hidden">숨은 조건이 포함된 글</span>
        </>
      )}
      {post.replyCount > 0 && (
        <span className="text-caption shrink-0 font-medium text-(--accent-ink)">
          <span className="visually-hidden">답글 </span>({post.replyCount})
        </span>
      )}
    </Link>
  );
}
