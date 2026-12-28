import { IconChevronRight, IconLock } from '@tabler/icons-react';
import Link from 'next/link';
import { Icon } from '../ui/icon';
import type { Section } from './board';
import { COMPANIES, type PostSummary } from './post';

interface BoardHighlightsProps {
  readonly posts: readonly PostSummary[];
  readonly notices: readonly PostSummary[];
  readonly section: Section;
  readonly onSelect: (section: Section) => void;
}

export function BoardHighlights({
  posts,
  notices,
  section,
  onSelect,
}: BoardHighlightsProps) {
  return (
    <div className="grid grid-cols-[2fr_1fr] gap-4 max-md:block">
      <section className="min-w-0 rounded-panel border border-line px-6 py-5 max-md:px-4 max-md:py-4">
        <h2 className="title-section flex min-h-8 items-center">
          기업별 최신 글
        </h2>
        <ul className="mt-3.5 grid divide-y divide-line-row max-md:mt-2">
          {COMPANIES.map((name) => {
            // 목록은 최신순이므로 기업마다 처음 만나는 글을 보여 준다.
            const latest = posts.find((post) => post.company === name);
            return (
              <li
                key={name}
                className="grid min-h-[45px] min-w-0 grid-cols-[9.5rem_minmax(0,1fr)] items-center gap-x-4 max-md:grid-cols-1 max-md:py-2"
              >
                <button
                  type="button"
                  aria-pressed={section === name}
                  onClick={() => onSelect(name)}
                  className="flex min-h-8 items-center justify-between gap-1 text-left font-semibold text-ink hover:text-blue-hover aria-pressed:text-blue-hover max-md:text-blue-hover"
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
      <section className="min-w-0 rounded-panel border border-line px-5 py-5 max-md:hidden">
        <h2 className="title-section">
          <button
            type="button"
            className="flex min-h-8 w-full items-center justify-between hover:text-blue-hover"
            onClick={() => onSelect('공지사항')}
          >
            Sphinx 공지
            <Icon icon={IconChevronRight} className="text-muted" size={17} />
          </button>
        </h2>
        <ol className="mt-3.5">
          {notices.slice(0, 5).map((post, index) => (
            <li key={post.id} className="flex items-center gap-2">
              <strong className="shrink-0 font-bold tabular-nums">
                {String(index + 1).padStart(2, '0')}
              </strong>
              <PostLink post={post} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function PostLink({ post }: { readonly post: PostSummary }) {
  return (
    <Link
      href={`/community/${post.id}`}
      title={post.title}
      className="flex h-9 min-w-0 items-center gap-2 text-ink hover:text-blue-hover"
    >
      <span className="truncate">{post.title}</span>
      {post.preview === null && (
        <>
          <Icon icon={IconLock} className="text-muted" size={14} />
          <span className="visually-hidden">숨은 조건이 포함된 글</span>
        </>
      )}
      {post.replyCount > 0 && (
        <span className="text-caption shrink-0 font-medium text-blue-hover">
          <span className="visually-hidden">답글 </span>({post.replyCount})
        </span>
      )}
    </Link>
  );
}
