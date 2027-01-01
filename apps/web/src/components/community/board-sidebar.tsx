import {
  IconChevronDown,
  IconMenu2,
  IconStar,
  IconStarFilled,
  IconUser,
} from '@tabler/icons-react';
import { useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { useGuestView } from '../account/guest-view';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import {
  ALL_POSTS,
  OTHER_SECTIONS,
  type BoardFilter,
  type Section,
} from './board';
import { COMPANIES } from './post';

interface BoardSidebarProps {
  readonly filter: BoardFilter;
  readonly problems: ReadonlyMap<string, string>;
  readonly onSelect: (filter: BoardFilter) => void;
}

interface BoardLink {
  readonly id: string;
  readonly title: string;
  readonly filter: BoardFilter;
}

function sectionLink(section: Section): BoardLink {
  return { id: section, title: section, filter: { ...ALL_POSTS, section } };
}

export function BoardSidebar({
  filter,
  problems,
  onSelect,
}: BoardSidebarProps) {
  const guest = useGuestView();
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [favorites, setFavorites] = useState<readonly string[]>([]);
  const companies = COMPANIES.map(sectionLink);
  const sections = OTHER_SECTIONS.map(sectionLink).filter(
    ({ title }) => !guest || !['내가 쓴 글', '스크랩한 글'].includes(title),
  );
  const byProblem: BoardLink[] = [...problems].map(([id, title]) => ({
    id,
    title,
    filter: { ...ALL_POSTS, problem: id },
  }));
  const starred = [...companies, ...sections, ...byProblem].filter((link) =>
    favorites.includes(link.id),
  );

  function select(value: BoardFilter) {
    setIsOpen(false);
    onSelect(value);
  }

  function toggleFavorite(id: string) {
    if (favorites.includes(id)) {
      setFavorites(favorites.filter((key) => key !== id));
    } else {
      setFavorites([...favorites, id]);
      setIsExpanded(true);
    }
  }

  function renderLinks(links: readonly BoardLink[]) {
    return (
      <ul>
        {links.map((link) => {
          const isFavorite = favorites.includes(link.id);
          const isActive =
            link.filter.section === filter.section &&
            (link.filter.section !== '전체글' ||
              link.filter.problem === filter.problem);
          return (
            <li key={link.id} className="flex items-center gap-1 pl-3">
              <button
                type="button"
                title={link.title}
                aria-pressed={isActive}
                onClick={() => select(link.filter)}
                className="h-10 min-w-0 flex-1 truncate text-left hover:text-(--accent-ink) aria-pressed:font-semibold aria-pressed:text-(--accent-ink)"
              >
                {link.title}
              </button>
              {!guest && (
                <button
                  type="button"
                  aria-pressed={isFavorite}
                  aria-label={`${link.title} 즐겨찾기`}
                  onClick={() => toggleFavorite(link.id)}
                  className="grid size-9 shrink-0 place-items-center rounded-control text-control-border-hover hover:bg-(--accent-soft) hover:text-(--accent-ink) aria-pressed:text-(--accent-ink)"
                >
                  <Icon
                    icon={isFavorite ? IconStarFilled : IconStar}
                    size={17}
                  />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <aside className="min-w-0">
      {!guest && (
        <div className="mb-1.5 pt-3.5 max-lg:hidden">
          <ButtonLink href="/activity" variant="secondary" className="w-full">
            <Icon icon={IconUser} size={17} />내 활동 보기
          </ButtonLink>
        </div>
      )}
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="community-menu"
        onClick={() => setIsOpen(!isOpen)}
        className="title-sub flex w-full items-center gap-2 border-b border-line pb-3 text-ink lg:hidden"
      >
        <Icon icon={IconMenu2} />
        커뮤니티 게시판
        <Icon
          icon={IconChevronDown}
          className={joinClassNames('ml-auto', isOpen && 'rotate-180')}
        />
      </button>
      <nav
        id="community-menu"
        aria-label="게시판"
        className={joinClassNames(
          'divide-y divide-line',
          !isOpen && 'max-lg:hidden',
        )}
      >
        {!guest && (
          <div>
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setIsExpanded(!isExpanded)}
              className="title-sub flex min-h-12 w-full items-center gap-1.5 px-3 text-ink hover:text-blue-hover"
            >
              즐겨찾기
              <Icon
                icon={IconStarFilled}
                size={16}
                className={
                  starred.length ? 'text-(--accent)' : 'text-control-border'
                }
              />
              <Icon
                icon={IconChevronDown}
                size={17}
                className={joinClassNames(
                  'ml-auto text-muted',
                  isExpanded && 'rotate-180',
                )}
              />
            </button>
            {isExpanded &&
              (starred.length ? (
                renderLinks(starred)
              ) : (
                <p className="text-cell px-3 pb-4 text-muted">
                  게시판 옆 별을 눌러 추가하세요.
                </p>
              ))}
          </div>
        )}
        <button
          type="button"
          aria-pressed={filter.section === '전체글' && filter.problem === 'all'}
          className="title-sub my-2 min-h-10 w-full rounded-control px-3 text-left text-ink hover:text-(--accent-ink) aria-pressed:bg-(--accent-soft) aria-pressed:text-(--accent-ink)"
          onClick={() => select(ALL_POSTS)}
        >
          전체글
        </button>
        <div className="py-4">
          <h2 className="title-sub mb-2 px-3">기업별 커뮤니티</h2>
          {renderLinks(companies)}
        </div>
        <div className="py-2">{renderLinks(sections)}</div>
        <div className="py-4">
          <h2 className="title-sub mb-2 px-3">문제별 게시판</h2>
          {renderLinks(byProblem)}
        </div>
      </nav>
    </aside>
  );
}
