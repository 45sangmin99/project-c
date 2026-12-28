import {
  COMPANIES,
  type Company,
  type PostCategory,
  type PostSummary,
} from './post';

export const OTHER_SECTIONS = [
  '공지사항',
  '내가 쓴 글',
  '스크랩한 글',
] as const;
export type Section = '전체글' | Company | (typeof OTHER_SECTIONS)[number];
export const CATEGORIES = ['전체글', '질문', '풀이 공유'] as const;

export interface BoardFilter {
  readonly section: Section;
  readonly category: PostCategory | '전체글';
  readonly problem: string;
}

export const ALL_POSTS: BoardFilter = {
  section: '전체글',
  category: '전체글',
  problem: 'all',
};

export function findCompany(value: string): Company | undefined {
  return COMPANIES.find((company) => company === value);
}

interface PostListOptions {
  readonly posts: readonly PostSummary[];
  readonly filter: BoardFilter;
  readonly submittedProblemIds: readonly string[];
  readonly viewerName: string;
  readonly saved: readonly string[];
}

export function listPosts({
  posts,
  filter,
  submittedProblemIds,
  viewerName,
  saved,
}: PostListOptions): readonly PostSummary[] {
  const { section, problem, category } = filter;
  const company = findCompany(section);
  const matches = posts.filter((post) => {
    if (company && post.company !== company) return false;
    if (section === '공지사항') return post.category === '공지사항';
    if (section === '스크랩한 글' && !saved.includes(post.id)) return false;
    if (section === '내가 쓴 글' && post.author !== viewerName) return false;
    if (section === '전체글' && post.category === '공지사항') return false;
    if (category !== '전체글' && post.category !== category) return false;
    if (problem === 'all') return true;
    if (!post.problem) return false;
    return problem === 'submitted'
      ? submittedProblemIds.includes(post.problem.id)
      : problem === post.problem.id;
  });
  // 첫 화면에만 최근 공지 두 건을 고정한다. 필터를 적용하면 검색 결과만 남긴다.
  if (section === '전체글' && problem === 'all' && category === '전체글') {
    return [
      ...posts.filter((post) => post.category === '공지사항').slice(0, 2),
      ...matches,
    ];
  }
  return matches;
}
