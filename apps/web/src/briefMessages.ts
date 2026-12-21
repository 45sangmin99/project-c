import { meetingCall, meetingChannel } from "../../../packages/core/meeting";

// The home demo represents a return to a busy inbox. No private messages
// from storage are uploaded or used to fill this example.
export const receivedCount = 1700;
type BriefMessage = {
  author: number;
  text: string;
  title: string;
  minutes: number;
  meeting?: boolean;
  clips?: boolean;
};
export const briefMessages: BriefMessage[] = [
  {
    ...meetingCall,
    title: "제주 " + meetingChannel.name + " · 30분째 진행 중",
    meeting: true,
  },
  {
    author: 2,
    title: "어젯밤 하이라이트",
    text: "어제 같이 한 게임 클립 올렸어. 마지막 역전골 꼭 봐!",
    clips: true,
    minutes: 24,
  },
  {
    author: 8,
    title: "토요일 대회, 탑·미드 두 자리 남음",
    text: "토요일 대회 탑이랑 미드 두 자리 남았어. 같이 할래?",
    minutes: 35,
  },
  {
    author: 3,
    title: "마크 건축 모임, 8시 반으로 변경",
    text: "오늘 마크 건축 모임 8시 반으로 바뀌었어! 광장에서 만나자.",
    minutes: 48,
  },
  {
    author: 7,
    title: "금요일 배그 스쿼드 한 자리 남음",
    text: "금요일에 배그 스쿼드 한 자리 비었어. 같이 할래?",
    minutes: 64,
  },
  {
    author: 4,
    title: "야식 주문, 오늘 10시 마감",
    text: "같이 야식 시킬 거면 오늘 밤 10시 전에 메뉴 알려줘!",
    minutes: 85,
  },
  {
    author: 6,
    title: "정글 탐험대 서버 주소 변경",
    text: "정글 탐험대 서버 주소 바꿨어. 예전 주소 대신 공지에 있는 주소로 와!",
    minutes: 127,
  },
  {
    author: 5,
    title: "주말 플레이리스트 투표, 자정 마감",
    text: "주말에 다 같이 들을 노래 투표가 오늘 자정에 끝나. 한 곡 골라줘!",
    minutes: 184,
  },
  {
    author: 9,
    title: "일요일 별 관측, 우천으로 연기",
    text: "일요일에 비가 온대서 별 보러 가는 건 다음 주로 미뤘어.",
    minutes: 243,
  },
  {
    author: 1,
    title: "오늘 밤 9시 내전 초대",
    text: "오늘 9시에 내전 가능?",
    minutes: 20,
  },
];
