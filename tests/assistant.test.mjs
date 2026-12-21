import test from "node:test";
import assert from "node:assert/strict";
import { localReply, displaySummaryNames } from "../packages/core/assistant.ts";
import { defaultPlan } from "../packages/core/plan.ts";

const context = {
  ids: [0, 1, 2, 3],
  plan: defaultPlan,
  recent: [],
  channel: "일반 채팅",
};

test("이전 자동 요약에서는 발화자 표시만 새 영어 이름으로 보여 준다", () => {
  const header = "일반 채팅에서 최근에 나온 얘기예요.\n\n";
  const line = "지우 · 민준님 초대했어요";
  assert.equal(
    displaySummaryNames(header + line),
    header + "Jamie · 민준님 초대했어요",
  );
  assert.equal(displaySummaryNames(line), line);
});

test("채팅 요약은 현재 채널의 메시지로만 작성한다", () => {
  assert.match(localReply("요약해 줘", context).text, /아직 메시지/);
  const recent = [{ author: 2, text: "저녁 9시에 게임방에서 보자", at: 1 }];
  const answer = localReply("파티 모집 요약해 줘", {
    ...context,
    channel: "파티 모집",
    recent,
  });
  assert.match(answer.text, /파티 모집/);
  assert.match(answer.text, /Ryan · 저녁 9시/);
  assert.doesNotMatch(answer.text, /일반 채팅/);
});
test("추천 게임을 바꾸고 일정 조회는 저장된 일정을 바꾸지 않는다", () => {
  const game = localReply("생존 게임 추천해 줘", context);
  assert.match(game.text, /Raft/);
  assert.notEqual(
    localReply("다른 게임 추천해 줘", { ...context, lastGame: game.gameId })
      .gameId,
    game.gameId,
  );
  const answer = localReply("다들 몇 시에 가능해?", context);
  assert.equal(answer.schedule, true);
  assert.match(answer.text, /21:00/);
  assert.equal(context.plan.from, 20);
});
test("인용한 시간으로 답장 초안을 만든다", () => {
  const quote = { name: "Jamie", text: "9시에 만나자" };
  assert.match(localReply("답장 추천해 줘", { ...context, quote }).text, /9시/);
  assert.equal(localReply("이 문장을 번역해 줘", context), null);
});
