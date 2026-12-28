export type PostCategory = '질문' | '풀이 공유';

export interface PostSummary {
  readonly id: string;
  readonly category: PostCategory;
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
