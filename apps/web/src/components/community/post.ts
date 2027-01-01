export const COMPANIES = [
  'Krafton',
  'MUSINSA',
  'CJ올리브영',
  'CJ올리브네트웍스',
] as const;
export type Company = (typeof COMPANIES)[number];

export type PostCategory = '질문' | '풀이 공유';

export interface PostSummary {
  readonly id: string;
  /** 공지와 기업을 지정하지 않은 일반 글에는 소속 게시판이 없다. */
  readonly company?: Company;
  /** 공지사항은 운영자가 등록한다. 글쓰기에서는 질문과 풀이 공유만 받는다. */
  readonly category: PostCategory | '공지사항';
  readonly title: string;
  /** 숨은 조건이 들어 있고 그 문제를 제출하지 않았으면 null이다. 서버가 본문을 보내지 않는다. */
  readonly preview: string | null;
  readonly author: string;
  /** 예: 12분 전 */
  readonly postedAt: string;
  readonly likeCount: number;
  readonly replyCount: number;
  /** 관련 문제가 없으면 null이다. */
  readonly problem: { readonly id: string; readonly title: string } | null;
}

export interface PostReply {
  readonly id: string;
  readonly author: string;
  readonly postedAt: string;
  /** 숨은 조건이 들어 있어 볼 수 없으면 null이다. */
  readonly text: string | null;
}

export interface PostDetails extends PostSummary {
  /** 볼 수 없는 글이면 비어 있다. */
  readonly paragraphs: readonly string[];
  readonly replies: readonly PostReply[];
}
