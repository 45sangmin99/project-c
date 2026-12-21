import { normalize, people, rooms } from "./catalog.ts";

// Demo voice notes shared by the welcome summary and follow-up questions.
export const meetingRoom = rooms.find((r) => r.id === "room-6")!;
export const meetingChannel = { id: "meeting", name: "여행 회의" };
export const meetingLink =
  "#/server/" + meetingRoom.id + "/voice/" + meetingChannel.id;
export const meetingAttendees = [0, ...meetingRoom.members];
export const presenter = people[5];

// All four friends are waiting for Alex, the fifth traveler.
const me = people[0];
const ryan = people[2];
const lily = people[5];
const ben = people[10];
export const meetingSummary = [
  {
    range: "00–08분",
    text: `제주 2박 3일 일정부터 봤어요. ${me.name}님이 제안한 첫날 코스는 우도였어요.`,
  },
  {
    range: "08–19분",
    text: `${ryan.name}님이 오후 2시에 도착해서 다섯 명이 함께 오전 배를 타기 어려워졌어요.`,
  },
  {
    range: "19–24분",
    text: "첫날은 공항에서 만나 함덕 해변으로 가고, 우도는 둘째 날 오전에 가기로 했어요.",
  },
  {
    range: "24–30분",
    text: `${lily.name}님은 함덕 숙소를, ${ben.name}님은 렌터카를 알아보기로 했어요.`,
  },
];
export const myAction =
  "제주공항 도착 시간을 알려 주세요. 다섯 명이 모이는 시간에 맞춰 렌터카를 찾을 거예요.";
export const nextAgenda = "함덕 숙소와 렌터카 최종 선택";
export const myMention = "@" + me.name;
export const meetingCall = {
  author: 8,
  text: `${myMention} 제주에 몇 시에 도착해? 여행 회의로 와!`,
  minutes: 1,
};

// Chat messages in the demo are separate from the private voice notes.
const meetingConversation: [number, number, string][] = [
  [30, 8, "제주 여행 회의 시작! 우리 다섯 명 2박 3일 일정부터 맞춰 보자 ✈️"],
  [29, 5, myMention + " 여행 회의 열었어. 어디야?"],
  [28, 2, myMention + " 우리 음성 채널에 다 모였어!"],
  [27, 10, "잠깐, " + myMention + " 설마 아직 자는 거야? ㅋㅋ"],
  [26, 8, myMention + " 지난번에 첫날 오전에 우도 가자고 했었지?"],
  [24, 5, myMention + " 네가 올린 일정표 보고 있어!"],
  [
    22,
    2,
    "나 비행기 표 다시 보니까 제주 도착이 오후 2시야… 오전 배 못 타겠다 🥲",
  ],
  [21, 2, myMention + " 넌 몇 시에 도착해?"],
  [20, 10, myMention + " 우도는 다 같이 가야지. 날짜 바꿔도 괜찮아?"],
  [18, 8, myMention + " 첫날은 공항에서 다 같이 만나면 어때?"],
  [16, 5, "첫날은 함덕에서 바다 보고, 둘째 날 아침에 우도 가자!"],
  [15, 10, myMention + " 네가 가고 싶다던 카페도 함덕이잖아"],
  [13, 2, myMention + " 그러면 나도 같이 배 탈 수 있어!"],
  [
    11,
    8,
    "그럼 첫날은 공항에서 만나서 함덕으로! 우도는 둘째 날 오전으로 옮길게.",
  ],
  [10, 5, myMention + " 함덕에서 다섯 명 묵을 만한 숙소 찾아볼게"],
  [8, 2, myMention + " 비행기 표 예매했어?"],
  [6, 10, myMention + " 렌터카는 내가 볼게. 몇 시부터 빌리면 될까?"],
  [5, 8, myMention + " 네 도착 시간만 확인하면 돼!"],
  [4, 5, myMention + " 우리 아직 여행 회의 중이야 👀"],
  [3, 10, myMention + " 공항에서 다 같이 차 받으러 가려고!"],
  [2, 2, myMention + " 나보다 늦게 도착하면 기다릴게 ㅋㅋ"],
  [meetingCall.minutes, meetingCall.author, meetingCall.text],
  [0.3, 5, myMention + " 우리 넷 다 기다리고 있어. 지금 들어와!"],
];

export const missedMentions = meetingConversation.filter(([, , text]) =>
  text.includes(myMention),
).length;

export function meetingMessages(now: number) {
  return meetingConversation.map(([minutes, author, text]) => ({
    author,
    text,
    at: now - minutes * 60_000,
  }));
}

export const meetingNotes = [
  {
    at: "02:10",
    author: 8,
    text: `지난번에 ${me.name}가 첫날 오전에 우도 가자고 해서 그렇게 짰었지? 제주에서 보낼 2박 3일 일정 다시 보자.`,
  },
  {
    at: "08:40",
    author: 2,
    text: "내 비행기가 제주에 오후 2시에 도착해. 첫날 오전 배는 같이 못 타겠어.",
  },
  {
    at: "14:20",
    author: 5,
    text: "우리 다섯 명이 같이 가려면 첫날은 함덕 해변에 가고, 둘째 날 아침에 우도 가는 게 어때?",
  },
  {
    at: "19:30",
    author: 8,
    text: "좋아. 첫날은 제주공항에서 만나서 함덕으로 가자. 우도는 둘째 날 오전으로 옮길게.",
  },
  {
    at: "24:00",
    author: 10,
    text: `${lily.name}가 함덕 숙소 알아보는 동안 내가 렌터카 비교해 볼게.`,
  },
  {
    at: "29:10",
    author: 8,
    text: `${me.name}가 몇 시에 도착하는지만 알면 렌터카 인수 시간을 정할 수 있어. 다음에 모이면 숙소랑 차를 고르자.`,
  },
];

export type MeetingIntent = "summary" | "reason" | "arrival" | "schedule";
export function meetingIntent(raw: string): MeetingIntent | undefined {
  const q = normalize(raw).replace(/[.?!,~]/g, "");
  if (/게임|내전|파티모집/.test(q)) return;
  const changed =
    /바뀌|바뀐|바뀜|바꼈|바꾼|바꿈|바꿨|바꿔|바꾸|변경|달라|수정|옮겼|미뤘/.test(
      q,
    );
  if (
    (changed && /왜|이유|어쩌다|어떻게|배경/.test(q)) ||
    /예전.*정했|원래.*(결정|정했)|왜.*(?:옮|미뤘|둘째날)|(?:우도|첫날|둘째날).*왜/.test(
      q,
    )
  )
    return "reason";
  if (
    /왜.*(?:불러|부르|불렀|찾아|찾고|멘션|기다)|(?:불렀|부른|찾는|멘션한)이유/.test(
      q,
    ) ||
    /내가할일|(?:내가|나는?)(?:뭘|뭐)(?:해야|해주면|하면|알려|준비)/.test(q)
  )
    return "arrival";

  const trip = /여행|제주|우도|함덕/.test(q);
  const discussion = /회의|미팅|논의|놓친내용|지금까지|음성채팅/.test(q);
  if (
    ((trip || discussion) &&
      /요약|정리|놓친|무슨|내용|결정|어떤얘기|뭐했/.test(q)) ||
    /^(?:다시)?요약(?:해줘|해봐)?$/.test(q)
  )
    return "summary";

  const next = /다음|후속|차기|회의(?:가)?끝|회의종료|회의일정/.test(q);
  const book = /잡|정해|정하|예약|조율|맞춰|언제할|언제가능/.test(q);
  if (
    next &&
    book &&
    (!trip || discussion) &&
    /일정|약속|시간|회의|미팅/.test(q) &&
    !/하지마|말아|말자|잡지마|안잡|취소|미루/.test(q)
  )
    return "schedule";
  if (trip && /일정|언제|어디|몇시|코스|계획/.test(q)) return "summary";
}

export function meetingReply(intent: MeetingIntent) {
  if (intent === "summary")
    return {
      meeting: intent,
      text: [
        "지난 30분 동안 다섯 명의 제주 여행 일정을 맞췄어요.",
        ...meetingSummary.map(({ range, text }) => range + "  " + text),
        `${me.name}님은 ${myAction}`,
        "다음 회의 안건은 " + nextAgenda + "이에요.",
      ].join("\n\n"),
    };
  if (intent === "reason")
    return {
      meeting: intent,
      text: [
        `${me.name}님이 지난 회의에서 제안한 대로 첫날 오전에 우도에 가기로 했었어요.`,
        `그런데 이번 회의 8분 40초에 ${ryan.name}님이 제주에 오후 2시에 도착한다고 했어요. 원래 일정대로라면 ${ryan.name}님만 오전 배를 못 타요.`,
        `그래서 ${lily.name}님이 함덕과 우도 순서를 바꾸자고 제안했어요. 19분 30초에 다섯 명이 함께 갈 수 있도록 첫날은 함덕 해변, 우도는 둘째 날 오전으로 정했어요.`,
      ].join("\n\n"),
    };
  if (intent === "arrival")
    return {
      meeting: intent,
      text: `친구 네 명이 ${me.name}님의 도착 시간을 기다리고 있어요. ${myAction} ${ben.name}님이 렌터카를 알아보고 있어요.`,
    };
  return {
    meeting: intent,
    text:
      "다음 여행 회의를 잡을게요. 서버 에이전트가 참여자 " +
      meetingAttendees.length +
      "명의 개인 에이전트에게 내일 가능한 시간만 요청했어요.",
  };
}

// The server only receives free windows, never the contents of a calendar.
export type FreeWindow = { id: number; start: number; end: number };
const windows: Record<number, [number, number]> = {
  0: [1110, 1290],
  8: [1170, 1260],
  2: [1200, 1320],
  5: [1080, 1230],
  10: [1140, 1260],
};
export function personalAvailability(id: number): FreeWindow | null {
  const slot = windows[id];
  return slot ? { id, start: slot[0], end: slot[1] } : null;
}
export function commonMeetingSlot(ids: number[], responses: FreeWindow[]) {
  if (!ids.length) return null;
  const slots = ids.map((id) => responses.find((item) => item.id === id));
  let start = 0;
  let end = 24 * 60;
  for (const slot of slots) {
    if (!slot) return null;
    start = Math.max(start, slot.start);
    end = Math.min(end, slot.end);
  }
  return end - start >= 30 ? { start, end: start + 30 } : null;
}
export function timeRange(slot: Pick<FreeWindow, "start" | "end">) {
  const clock = (value: number) =>
    String(Math.floor(value / 60)).padStart(2, "0") +
    ":" +
    String(value % 60).padStart(2, "0");
  return clock(slot.start) + "–" + clock(slot.end);
}
export function meetingSpeaker(id: number) {
  return people[id].name + (id === 0 ? " (나)" : "");
}
