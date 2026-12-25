export interface PostSummary {
  readonly id: string;
  readonly category: string;
  readonly title: string;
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
  readonly text: string;
}
