import test from "node:test";
import assert from "node:assert/strict";
import {
  localReply,
  modelContext,
  modelMessages,
} from "../packages/core/assistant.ts";
import { defaultPlan } from "../packages/core/plan.ts";
import {
  commonMeetingSlot,
  meetingAttendees,
  meetingCall,
  meetingChannel,
  meetingRoom,
  meetingLink,
  nextAgenda,
  meetingMessages,
  missedMentions,
  myMention,
  meetingIntent,
  meetingNotes,
  personalAvailability,
  timeRange,
} from "../packages/core/meeting.ts";

const context = {
  meeting: true,
  ids: meetingAttendees,
  plan: defaultPlan,
  recent: [{ author: 8, text: "일반 채팅에서 나온 별도 이야기", at: 1 }],
  channel: "일반 채팅",
};

test("홈에서 나를 부르는 여행 알림은 같은 여행 회의 채널과 채팅에 연결된다", () => {
  assert.equal(meetingRoom.name, "제주 여행");
  assert.equal(meetingChannel.name, "여행 회의");
  assert.equal(
    meetingLink,
    "#/server/" + meetingRoom.id + "/voice/" + meetingChannel.id,
  );
  const now = Date.now();
  assert.match(meetingCall.text, /@Alex.*제주.*도착/);
  assert.deepEqual(
    meetingMessages(now).find((m) => m.text === meetingCall.text),
    {
      at: now - meetingCall.minutes * 60_000,
      author: meetingCall.author,
      text: meetingCall.text,
    },
  );
});

test("네 명이 보낸 멘션이 지난 30분의 시간순으로 표시된다", () => {
  const now = Date.UTC(2026, 11, 22, 12);
  const messages = meetingMessages(now);
  const calls = messages.filter((line) => line.text.includes(myMention));
  assert.equal(myMention, "@Alex");
  assert.equal(calls.length, missedMentions);
  assert.equal(calls.length, 19);
  assert.deepEqual(
    new Set(calls.map((m) => m.author)),
    new Set(meetingAttendees.slice(1)),
  );
  assert.equal(messages[0].at, now - 30 * 60000);
  assert.ok(
    messages.every(
      (m, index) => m.at <= now && (!index || messages[index - 1].at < m.at),
    ),
  );
});

test("회의 요약은 중간 입장 전부터 30분 전체를 다루며 사용자에게 맡긴 일을 알려준다", () => {
  const answer = localReply("회의 요약해줘", context);
  assert.equal(answer.meeting, "summary");
  for (const label of [
    "00–08분",
    "08–19분",
    "19–24분",
    "24–30분",
    "제주공항 도착 시간",
    "함덕 해변",
    "우도는 둘째 날 오전",
    nextAgenda,
  ]) {
    assert.ok(answer.text.includes(label));
  }
  assert.doesNotMatch(answer.text, /일반 채팅에서/);
  assert.match(
    localReply("일반 채팅 요약해 줘", context).text,
    /일반 채팅에서/,
  );
  assert.equal(
    localReply("회의 요약해줘", { ...context, meeting: false }).meeting,
    undefined,
  );
});

test("우도 일정이 바뀐 이유를 당초 계획과 도착 시간, 새 일정으로 설명한다", () => {
  const answer = localReply("내가 예전에 뭐 정했는데 왜 바뀜", context);
  assert.equal(answer.meeting, "reason");
  assert.match(answer.text, /Alex님.*첫날 오전.*우도/);
  assert.match(answer.text, /Ryan님.*오후 2시/);
  assert.match(answer.text, /Lily님.*함덕.*우도는 둘째 날 오전/);
  assert.ok(
    meetingNotes.some(
      (note) => note.at === "08:40" && note.text.includes("오후 2시"),
    ),
  );
  assert.equal(meetingIntent("우도를 왜 둘째 날로 옮겼어?"), "reason");
  assert.equal(meetingIntent("일정이 왜 변경됐어?"), "reason");
});

test("호출 이유와 여행 일정 질문이 게임 일정이나 다음 회의 예약으로 빠지지 않는다", () => {
  for (const q of ["왜 나 불렀어?", "내가 뭘 알려주면 돼?", "나 뭐 해야 해?"]) {
    const answer = localReply(q, context);
    assert.equal(answer.meeting, "arrival");
    assert.match(answer.text, /제주공항 도착.*렌터카/);
    assert.equal(modelContext(q, context, answer, false), null);
  }
  for (const q of [
    "우도 언제 가?",
    "제주 여행 일정 좀 알려줘",
    "여행 회의 요약해 줘",
    "제주 일정 정리해 줘",
    "우리 여행 언제 우도 가?",
  ]) {
    const answer = localReply(q, context);
    assert.equal(answer.meeting, "summary", q);
    assert.match(answer.text, /함덕.*둘째 날/);
    assert.doesNotMatch(answer.text, /게임|하이라이트|공유 안내/);
  }
  assert.equal(meetingIntent("다음 여행 회의 일정 잡아줘"), "schedule");
  assert.equal(meetingIntent("다음 주 제주 여행 일정 좀 알려줘"), "summary");
});

test("회의 응답과 개인 에이전트의 시간 정보는 모델 문맥으로 보내지 않는다", () => {
  const turns = [
    "회의 요약해줘",
    "내가 예전에 뭐 정했는데 왜 바뀜",
    "회의가 끝났으니 다음 일정을 잡아야 해.",
  ].map((question) => {
    const answer = localReply(question, context);
    assert.ok(answer.meeting);
    assert.equal(modelContext(question, context, answer, false), null);
    return { question, answer };
  });
  assert.equal(turns[2].answer.meeting, "schedule");
  assert.deepEqual(modelMessages("안녕", undefined, turns), [
    { role: "user", content: "안녕" },
  ]);
  assert.equal(localReply("다음 게임 일정 알려 줘", context).schedule, true);
  assert.equal(
    localReply("회의 요약해줘", {
      ...context,
      quote: { name: "Chris", text: "인용" },
    }).meeting,
    undefined,
  );
});

test("조회와 요약만으로 진행 중인 회의를 종료하지 않는다", () => {
  assert.equal(meetingIntent("다음 회의 일정 잡아줘"), "schedule");
  assert.equal(meetingIntent("다음 회의 일정은 잡지 마"), undefined);
  assert.equal(meetingIntent("다음 회의 일정이 왜 바뀜"), "reason");
  assert.equal(
    meetingIntent("회의 내용이랑 다음 일정까지 요약해줘"),
    "summary",
  );
});

test("5명 전원의 가용 시간을 모아 답변 순서와 관계없이 공통 30분을 계산한다", () => {
  const slots = meetingAttendees.map(personalAvailability);
  assert.equal(slots.length, 5);
  assert.equal(commonMeetingSlot(meetingAttendees, slots.slice(1)), null);
  assert.equal(
    commonMeetingSlot(meetingAttendees, [slots[1], ...slots.slice(1)]),
    null,
  );
  assert.equal(
    timeRange(commonMeetingSlot(meetingAttendees, slots.reverse())),
    "20:00–20:30",
  );
  assert.equal(personalAvailability(900), null);
});

test("응답 누락과 30분 미만의 겹침에는 회의를 확정하지 않는다", () => {
  const a = { id: 1, start: 1080, end: 1140 };
  const b = { id: 2, start: 1110, end: 1170 };
  assert.deepEqual(commonMeetingSlot([1, 2], [a, b]), {
    start: 1110,
    end: 1140,
  });
  assert.equal(commonMeetingSlot([1, 2], [a, { ...b, start: 1111 }]), null);
  assert.equal(commonMeetingSlot([1, 2], [a, { ...b, start: 1160 }]), null);
  assert.equal(commonMeetingSlot([], []), null);
});
