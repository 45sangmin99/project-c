import type { PostDetails, PostReply } from '@/components/community/post';

// 화면을 잡기 위한 예시 값이다. 커뮤니티 API가 생기면 이 파일을 지운다.

/** 가려진 글은 답글을 받지 못하고 개수만 안다. */
type SamplePost = Omit<PostDetails, 'replyCount'> & {
  readonly hiddenReplyCount?: number;
};

const CALL_CENTER = { id: '1007', title: '고객센터의 대기 시간을 줄여라' };
const SALES = { id: '1003', title: '중복 주문을 걸러 매출 집계하기' };
const MEETING = { id: '1001', title: '겹치지 않는 회의 시간 찾기' };
const BAKERY = { id: '1004', title: '떨어지기 전에 재료 주문하기' };

function createReplies(
  postId: string,
  replies: readonly Omit<PostReply, 'id'>[],
): readonly PostReply[] {
  return replies.map((reply, index) => ({
    id: `${postId}-${index}`,
    ...reply,
  }));
}

const POSTS: readonly SamplePost[] = [
  {
    id: '1',
    category: '질문',
    title: '고객에게 첫 질문으로 무엇을 묻나요?',
    preview: '의뢰가 한 줄뿐이라 어디서부터 물어야 할지 모르겠습니다.',
    author: 'minsoo',
    postedAt: '12분 전',
    likeCount: 32,
    problem: CALL_CENTER,
    paragraphs: [
      '상담 대기를 줄여 달라는 의뢰를 풀고 있습니다. 의뢰가 한 줄뿐이라 고객에게 무엇부터 물어야 할지 모르겠습니다.',
      '처음에는 “필요한 기능을 모두 알려 주세요”라고 물었는데, 어떤 부분이 궁금한지 되물으셨습니다. 그 뒤로 기능을 하나씩 물었지만 이미 정해 둔 화면을 확인받는 느낌이었습니다.',
      '다들 첫 질문을 어떻게 여시나요? 질문 하나로 다음 질문까지 이어진 경험이 있으면 알려 주세요.',
    ],
    replies: createReplies('1', [
      {
        author: 'devjun',
        postedAt: '방금 전',
        text: '지금 가장 불편한 점이 언제 생기는지부터 물어봐요. 때를 알면 그때 무엇이 달라지는지도 자연스럽게 물을 수 있었어요.',
      },
      {
        author: 'sora',
        postedAt: '2분 전',
        text: '저는 최근에 있었던 일 하나를 처음부터 끝까지 말해 달라고 해요. 기능을 묻는 것보다 답이 길게 돌아왔어요.',
      },
      { author: 'haneul', postedAt: '3분 전', text: null },
      {
        author: 'jungle_01',
        postedAt: '5분 전',
        text: '받은 파일을 먼저 열어 보고, 이해되지 않는 값을 골라 물어보세요. 고객도 답하기 쉬워해요.',
      },
      {
        author: 'yeon',
        postedAt: '8분 전',
        text: '만든 도구를 누가 언제 쓰는지 먼저 물어요. 화면을 어떻게 만들지 정하기 쉬웠어요.',
      },
      {
        author: 'minsoo',
        postedAt: '10분 전',
        text: '다들 고맙습니다. 불편한 때부터 물어보겠습니다.',
      },
    ]),
  },
  {
    id: '2',
    category: '풀이 공유',
    title: '데이터에서 숨은 조건을 찾은 방법',
    preview:
      '받은 파일을 열면 빈 칸과 유난히 큰 값부터 셉니다. 고객에게 물을 것이 거기서 나왔습니다.',
    author: 'jungle_01',
    postedAt: '38분 전',
    likeCount: 48,
    problem: null,
    paragraphs: [
      '받은 파일을 열면 빈 칸과 유난히 큰 값부터 셉니다. 고객에게 물을 것이 거기서 나왔습니다.',
      '이상한 값을 찾으면 바로 고치지 않고 어떤 경우에 생기는지 물었습니다. 잘못된 값인 줄 알았는데 업무에서 일부러 쓰는 값인 때도 있었습니다.',
    ],
    replies: createReplies('2', [
      {
        author: 'devjun',
        postedAt: '20분 전',
        text: '저는 같은 값이 유난히 많은 열도 함께 봐요.',
      },
      {
        author: 'yeon',
        postedAt: '31분 전',
        text: '이상한 값을 하나 골라 그대로 보여 주면 답이 빨리 나왔어요.',
      },
    ]),
  },
  {
    id: '3',
    category: '풀이 공유',
    title: '대기 순서를 다시 짠 과정',
    preview: null,
    author: 'haneul',
    postedAt: '2시간 전',
    likeCount: 11,
    hiddenReplyCount: 5,
    problem: CALL_CENTER,
    paragraphs: [],
    replies: [],
  },
  {
    id: '4',
    category: '질문',
    title: '합계가 맞는지 어떻게 확인하셨나요?',
    preview: '테스트는 통과했는데 실제 합계와 같은지 자신이 없었습니다.',
    author: 'devjun',
    postedAt: '5시간 전',
    likeCount: 17,
    problem: SALES,
    paragraphs: [
      '테스트는 통과했는데 실제 합계와 같은지 자신이 없었습니다. 테스트도 AI가 써 준 것이라 같은 실수를 했을 수 있겠다고 생각했습니다.',
      '제출하기 전에 결과를 어떻게 확인하셨는지 궁금합니다.',
    ],
    replies: createReplies('4', [
      {
        author: 'ljm',
        postedAt: '4시간 전',
        text: '주문 두 건만 골라 손으로 더해 보고 보고서와 맞춰 봤어요. 그때 빠진 주문을 찾았어요.',
      },
      {
        author: 'sora',
        postedAt: '4시간 전',
        text: '답을 아는 작은 자료를 직접 만들어 넣어 봤습니다.',
      },
    ]),
  },
  {
    id: '5',
    category: '풀이 공유',
    title: '회의 시간 후보를 세 개만 보여 준 이유',
    preview: '가능한 시간을 모두 보여 줬더니 고객이 고르기 어렵다고 했습니다.',
    author: 'sora',
    postedAt: '어제',
    likeCount: 26,
    problem: MEETING,
    paragraphs: [
      '가능한 시간을 모두 보여 줬더니 고객이 고르기 어렵다고 했습니다. 그래서 몇 개면 충분한지 다시 물었습니다.',
      '세 개만 보여 주고 더 필요하면 펼치게 바꿨습니다. 코드는 짧아졌고 고객의 반응은 더 좋았습니다.',
    ],
    replies: createReplies('5', [
      {
        author: 'minsoo',
        postedAt: '어제',
        text: '저는 40개를 다 보여 줬는데 이 글을 먼저 볼 걸 그랬어요.',
      },
    ]),
  },
  {
    id: '6',
    category: '풀이 공유',
    title: '재료 주문 기준을 정한 방법',
    preview: null,
    author: 'jungle_01',
    postedAt: '어제',
    likeCount: 9,
    hiddenReplyCount: 4,
    problem: BAKERY,
    paragraphs: [],
    replies: [],
  },
  {
    id: '7',
    category: '질문',
    title: '제출 후 질문 10분을 어떻게 나눠 쓰나요?',
    preview: '다섯 개에 다 답하려니 마지막 답이 늘 짧아집니다.',
    author: 'yeon',
    postedAt: '2일 전',
    likeCount: 21,
    problem: null,
    paragraphs: [
      '다섯 개에 다 답하려니 마지막 답이 늘 짧아집니다. 한 질문에 시간을 얼마나 쓰시나요?',
    ],
    replies: createReplies('7', [
      {
        author: 'devjun',
        postedAt: '2일 전',
        text: '먼저 다섯 개를 한 줄씩 채우고, 남은 시간에 자신 있는 것부터 늘려 써요.',
      },
    ]),
  },
];

export const samplePosts: readonly PostDetails[] = POSTS.map(
  ({ hiddenReplyCount, ...post }) => ({
    ...post,
    replyCount: hiddenReplyCount ?? post.replies.length,
  }),
);
