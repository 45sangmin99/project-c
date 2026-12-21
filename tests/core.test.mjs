import test from "node:test";
import assert from "node:assert/strict";
import {
  people,
  rooms,
  recommendations,
  games,
} from "../packages/core/catalog.ts";
import { compare, requirements } from "../packages/core/specs.ts";
import {
  defaultPlan,
  requestPlan,
  availability,
} from "../packages/core/plan.ts";

test("모든 사용자가 서로 다른 영문 표시 이름을 갖는다", () => {
  assert.ok(people.every((person) => /^[A-Z][a-z]+$/.test(person.name)));
  assert.equal(
    new Set(people.map((person) => person.name)).size,
    people.length,
  );
});

test("첫 라운지의 참여자별 취향으로 정렬하고 프롬프트를 필터링한다", () => {
  const ids = [0, ...rooms[0].voice];
  assert.deepEqual(
    ids.map((i) => people[i].name),
    ["Alex", "Jamie", "Ryan", "Mia"],
  );
  assert.equal(recommendations(ids)[0].name, "PEAK");
  assert.equal(recommendations(ids, "생존게임추천해줘")[0].name, "Raft");
  assert.equal(recommendations(ids, "딥락갤럭틱")[0].id, 548430);
  assert.equal(recommendations(ids, "없는게임").length, 0);
});
test("게임 5개의 최소·권장 사양과 예시 PC를 비교한다", () => {
  for (const game of games) assert.ok(requirements[game.id]);
  assert.equal(compare(1, 3527290).level, "권장 충족");
  assert.deepEqual(compare(2, 3527290).gaps, ["gpu", "ram"]);
  assert.equal(compare(2, 728880).level, "권장 충족");
});
test("개인 일정 변경에 맞춰 공통 시간과 알림을 이동한다", () => {
  const ids = [0, 1, 2, 3];
  assert.equal(availability(ids, 20).start, 21);
  const changed = requestPlan("오후10시부터가능해", defaultPlan);
  const { start, end, reminder } = availability(ids, changed.from);
  assert.deepEqual([start, end, reminder], [22, 23, "21:50"]);
  assert.equal(defaultPlan.from, 20);
  assert.equal(requestPlan("10분전에불러줘", changed).notify, true);
  assert.equal(
    requestPlan("내알림취소", { ...changed, notify: true }).notify,
    false,
  );
});
test("불가능한 시간과 지원하지 않는 알림 요청을 구분한다", () => {
  assert.equal(typeof requestPlan("23시부터", defaultPlan), "string");
  assert.equal(typeof requestPlan("30분전에알려줘", defaultPlan), "string");
  assert.equal(requestPlan("PEAK", defaultPlan), null);
});
