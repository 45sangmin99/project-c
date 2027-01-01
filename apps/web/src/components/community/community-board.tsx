import {
  IconChevronDown,
  IconLayoutList,
  IconList,
  IconPencil,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { useGuestView } from '../account/guest-view';
import { Button, ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { EmptyState } from '../ui/layout';
import { ALL_POSTS, CATEGORIES, listPosts, type BoardFilter } from './board';
import { BoardHighlights } from './board-highlights';
import { BoardSidebar } from './board-sidebar';
import type { PostSummary } from './post';
import { StoryFeed } from './story-feed';
import { PostTable } from './post-table';

const PAGE_SIZE = 10;

interface CommunityBoardProps {
  readonly filter: BoardFilter;
  readonly onFilter: (filter: BoardFilter) => void;
  readonly posts: readonly PostSummary[];
  readonly submittedProblemIds: readonly string[];
  readonly viewerName: string;
}

export function CommunityBoard({
  filter,
  onFilter,
  posts,
  submittedProblemIds,
  viewerName,
}: CommunityBoardProps) {
  const guest = useGuestView();
  const [isFeed, setIsFeed] = useState(true);
  const showFeed = isFeed && filter.section !== '공지사항';
  const [saved, setSaved] = useState<readonly string[]>([]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const listRef = useRef<HTMLElement>(null);

  const problems = new Map(
    posts.flatMap(({ problem }) =>
      problem ? [[problem.id, problem.title]] : [],
    ),
  );
  const notices = posts.filter((post) => post.category === '공지사항');
  const results = listPosts({
    posts,
    filter,
    submittedProblemIds,
    viewerName,
    saved,
  });
  const title =
    filter.section !== '전체글'
      ? filter.section
      : filter.problem === 'submitted'
        ? '내가 제출한 문제'
        : (problems.get(filter.problem) ?? filter.section);
  // 피드에서는 공지를 별도 영역에 모아 같은 글이 두 번 노출되지 않게 한다.
  const matches =
    showFeed && filter.section === '전체글'
      ? results.filter((post) => post.category !== '공지사항')
      : results;
  const visible = matches.slice(0, limit);

  function changeFilter(next: BoardFilter) {
    onFilter(next);
    setLimit(PAGE_SIZE);
  }

  function selectBoard(next: BoardFilter) {
    changeFilter(next);
    // 터치 화면에서 게시판 메뉴가 접힌 다음 목록 위치를 계산한다.
    requestAnimationFrame(() =>
      listRef.current?.scrollIntoView({ block: 'start' }),
    );
  }

  function toggleSaved(id: string) {
    setSaved(
      saved.includes(id) ? saved.filter((key) => key !== id) : [...saved, id],
    );
  }

  return (
    <div className="grid grid-cols-[18%_minmax(0,1fr)] gap-x-[3%] gap-y-5 max-lg:grid-cols-1">
      <BoardSidebar
        problems={problems}
        filter={filter}
        onSelect={selectBoard}
      />
      <div
        className={
          showFeed
            ? 'grid min-w-0 items-start gap-7 min-[1180px]:grid-cols-[minmax(0,1fr)_29%]'
            : 'grid min-w-0 gap-9'
        }
      >
        <section
          className="min-w-0 scroll-mt-[96px]"
          aria-label="글 목록"
          ref={listRef}
        >
          <div className="mb-5 flex items-center justify-between gap-3 max-md:mb-3">
            <div className="min-w-0">
              <h2 className="text-[1.875rem] leading-tight font-bold tracking-[-0.04em] max-md:text-[1.5rem]">
                {title === '전체글' ? '커뮤니티' : title}
              </h2>
              {title === '전체글' && (
                <p className="mt-2 text-[0.9375rem] text-muted max-md:hidden">
                  문제를 풀며 생긴 질문과 나만의 풀이를 나눠 보세요.
                </p>
              )}
            </div>
            {!guest && (
              <ButtonLink
                variant="primary"
                className="shrink-0"
                href="/community/new"
              >
                <Icon icon={IconPencil} size={18} /> 글쓰기
              </ButtonLink>
            )}
          </div>
          {filter.section !== '공지사항' && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 border-b border-line max-md:mb-3">
              <div
                className="-mb-px flex gap-6 max-md:gap-4"
                role="group"
                aria-label="글 종류"
              >
                {CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={filter.category === category}
                    className="min-h-11 whitespace-nowrap border-b-2 border-transparent px-0.5 font-medium text-muted hover:text-ink aria-pressed:border-(--accent) aria-pressed:font-bold aria-pressed:text-ink max-md:text-[0.875rem]"
                    onClick={() => changeFilter({ ...filter, category })}
                  >
                    {category}
                  </button>
                ))}
              </div>
              <div className="flex min-w-0 items-center gap-3 max-md:order-first max-md:w-full max-md:justify-between">
                <label className="text-cell relative flex min-w-0 items-center text-body max-md:flex-1">
                  <span className="visually-hidden">관련 문제</span>
                  <select
                    value={filter.problem}
                    onChange={(event) =>
                      changeFilter({ ...filter, problem: event.target.value })
                    }
                    className="h-9 max-w-44 cursor-pointer appearance-none truncate rounded-small border-0 bg-transparent pr-6 [font:inherit] text-[inherit] text-right hover:text-blue-hover max-md:w-full max-md:max-w-none max-md:bg-soft max-md:pl-3 max-md:text-left"
                  >
                    <option value="all">모든 문제</option>
                    {!guest && (
                      <option value="submitted">내가 제출한 문제</option>
                    )}
                    {[...problems].map(([id, label]) => (
                      <option value={id} key={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <Icon
                    icon={IconChevronDown}
                    className="pointer-events-none absolute right-1"
                    size={16}
                  />
                </label>
                <div
                  role="group"
                  aria-label="글 보기 방식"
                  className="flex shrink-0 rounded-control bg-track p-0.5"
                >
                  {[
                    { feed: true, label: '이야기 보기', icon: IconLayoutList },
                    { feed: false, label: '목록 보기', icon: IconList },
                  ].map(({ feed, label, icon }) => (
                    <button
                      key={label}
                      type="button"
                      title={label}
                      aria-label={label}
                      aria-pressed={isFeed === feed}
                      onClick={() => setIsFeed(feed)}
                      className="grid h-8 w-9 place-items-center rounded-small text-muted hover:text-ink aria-pressed:bg-blue aria-pressed:text-on-fill"
                    >
                      <Icon icon={icon} size={18} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {matches.length === 0 ? (
            <EmptyState
              title="조건에 맞는 글이 없어요"
              description={
                filter.section === '스크랩한 글' && !saved.length
                  ? '글 옆의 북마크를 누르면 여기에 모여요.'
                  : filter.section === '내가 쓴 글' &&
                      !posts.some((post) => post.author === viewerName)
                    ? '글쓰기를 눌러 첫 질문이나 풀이를 남겨 보세요.'
                    : '다른 종류나 문제를 골라 보세요.'
              }
              action={
                <Button onClick={() => changeFilter(ALL_POSTS)}>
                  전체글 보기
                </Button>
              }
            />
          ) : showFeed ? (
            <StoryFeed posts={visible} saved={saved} onSave={toggleSaved} />
          ) : (
            <PostTable posts={visible} saved={saved} onSave={toggleSaved} />
          )}
          {visible.length < matches.length && (
            <div className="flex justify-center py-5">
              <Button size="small" onClick={() => setLimit(limit + PAGE_SIZE)}>
                이전 글 더 보기
              </Button>
            </div>
          )}
        </section>
        <BoardHighlights
          isRail={showFeed}
          posts={posts}
          section={filter.section}
          notices={notices}
          onSelect={(section) => selectBoard({ ...ALL_POSTS, section })}
        />
      </div>
    </div>
  );
}
