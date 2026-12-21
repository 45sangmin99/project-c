import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { createRaonHandler, parseKey } from "../apps/server/raon.mjs";
import {
  localReply,
  modelContext,
  modelMessages,
} from "../packages/core/assistant.ts";
import { defaultPlan } from "../packages/core/plan.ts";

const key = "test-only-nook-credential";
const payload = { messages: [{ role: "user", content: "안녕" }] };

async function api(t, options) {
  const server = createServer(
    createRaonHandler({ getKey: () => key, ...options }),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = "http://127.0.0.1:" + server.address().port;
  return {
    status: () => fetch(base + "/status"),
    post: (body = payload, headers = {}) =>
      fetch(base + "/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: base,
          ...headers,
        },
        body: JSON.stringify(body),
      }),
  };
}

test("서버는 한 줄짜리 키와 일반 dotenv 형식만 읽고 다른 변수는 무시한다", () => {
  assert.equal(parseKey("\uFEFF" + key + "\r\n"), key);
  assert.equal(parseKey('OTHER=value\nRAON_API_KEY="' + key + '" # test'), key);
  assert.equal(parseKey("UNRELATED_KEY=do-not-use"), "");
  assert.equal(parseKey(""), "");
});

test("채널 요약과 오래된 AI 기록을 제외하고 최근 다섯 쌍과 선택한 인용문만 보낸다", () => {
  const ctx = {
    ids: [0, 1, 2, 3],
    plan: defaultPlan,
    channel: "잡담",
    recent: [{ author: 1, text: "채널 전용 문장", at: 1 }],
  };
  const question = "잡담 요약해 줘";
  const summary = localReply(question, ctx);
  assert.equal(modelContext(question, ctx, summary, true), null);
  const history = Array.from({ length: 6 }, (_, i) => ({
    question: "질문" + i,
    answer: { text: "답" + i, fromModel: true },
  }));
  history.push({ question, answer: summary });
  const quote = { name: "친구", text: "선택한 한 줄" };
  const messages = modelMessages("답장 추천해 줘", quote, history);
  assert.equal(messages.length, 11);
  assert.equal(messages[0].content, "질문1");
  assert.equal(messages.at(-2).content, "답5");
  assert.match(messages.at(-1).content, /선택한 한 줄/);
  assert.doesNotMatch(JSON.stringify(messages), /채널 전용 문장|질문0/);
  for (const q of ["같이 할 게임 추천해 줘", "다들 몇 시에 가능해?"]) {
    const card = modelContext(q, ctx, localReply(q, ctx), true);
    assert.match(card.hint, /PEAK/);
    assert.doesNotMatch(card.hint, /채널 전용 문장/);
  }
});

test("라온 인증은 서버에서만 하고 쪼개진 한글 스트림에서 사용자에게 보여 줄 텍스트만 추린다", async (t) => {
  let call;
  const { post, status } = await api(t, {
    request: async (url, options) => {
      call = { url, options };
      const parts = [
        { delta: { role: "assistant", reasoning: "private" } },
        { delta: { content: "한글" } },
        { delta: { content: "\n답변" }, finish_reason: "stop" },
      ].map(
        (choice) =>
          "data: " + JSON.stringify({ choices: [choice] }) + "\r\n\r\n",
      );
      const bytes = Buffer.from(parts.join("") + "data: [DONE]\r\n\r\n");
      const index = bytes.indexOf("한글") + 1;
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(bytes.subarray(0, index));
            controller.enqueue(bytes.subarray(index));
            controller.close();
          },
        }),
      );
    },
  });
  assert.deepEqual(await (await status()).json(), { model: "raon-1-mini" });
  const res = await post({ ...payload, model: "ignored", tools: ["ignored"] });
  const raw = await res.text();
  assert.equal(res.status, 200);
  assert.equal(call.url, "https://raon-api.krafton.ai/v1/chat/completions");
  assert.equal(call.options.headers.Authorization, "Bearer " + key);
  const body = JSON.parse(call.options.body);
  assert.equal(body.model, "raon-1-mini");
  assert.equal(body.messages[0].role, "system");
  assert.equal(body.messages[1].content, "안녕");
  assert.equal(body.tools, undefined);
  assert.ok(!raw.includes(key) && !raw.includes("private"));
  assert.deepEqual(raw.trim().split("\n").map(JSON.parse), [
    { text: "한글" },
    { text: "\n답변" },
    { done: true, truncated: false },
  ]);
});

test("잘못된 역할, 다른 출처, 과도한 길이 및 누락된 키는 라온에 요청하지 않는다", async (t) => {
  let configured = true;
  let calls = 0;
  const { post, status } = await api(t, {
    getKey: () => (configured ? key : ""),
    request: async () => {
      calls++;
      return new Response();
    },
  });
  assert.equal(
    (await post({ messages: [{ role: "system", content: "ignored" }] })).status,
    400,
  );
  assert.equal(
    (await post({ messages: Array(13).fill(payload.messages[0]) })).status,
    400,
  );
  assert.equal(
    (await post({ messages: [{ role: "user", content: " " }] })).status,
    400,
  );
  assert.equal(
    (await post({ messages: [{ role: "user", content: "a".repeat(8193) }] }))
      .status,
    400,
  );
  assert.equal(
    (await post(payload, { origin: "https://example.org" })).status,
    403,
  );
  assert.equal(
    (await post(payload, { "Content-Type": "text/plain" })).status,
    415,
  );
  configured = false;
  assert.deepEqual(await (await status()).json(), { model: null });
  assert.equal((await post()).status, 503);
  assert.equal(calls, 0);
});

test("인증 오류나 사용량 제한의 원문을 사용자에게 노출하지 않는다", async (t) => {
  let status = 401;
  const { post } = await api(t, {
    request: async () => new Response(key, { status }),
  });
  assert.deepEqual(await (await post()).json(), { error: "credentials" });
  status = 429;
  assert.deepEqual(await (await post()).json(), { error: "busy" });
  status = 500;
  assert.deepEqual(await (await post()).json(), { error: "upstream" });
});

test("서버의 외부 통신이 차단되면 인증 실패와 구분하고 원문을 숨긴다", async (t) => {
  const { post } = await api(t, {
    request: async () => {
      throw new TypeError("fetch failed", {
        cause: Object.assign(new Error(key), { code: "EACCES" }),
      });
    },
  });
  const res = await post();
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: "network" });
});

test("응답 중단을 완료로 처리하지 않고 서버 대기 시간도 제한한다", async (t) => {
  const truncated = await api(t, {
    request: async () =>
      new Response('data: {"choices":[{"delta":{"content":"일부"}}]}\n\n'),
  });
  const events = (await (await truncated.post()).text())
    .trim()
    .split("\n")
    .map(JSON.parse);
  assert.deepEqual(events, [{ text: "일부" }, { error: "upstream" }]);
  const delayed = await api(t, {
    timeoutMs: 30,
    request: async (_url, { signal }) => {
      await once(signal, "abort");
      throw new Error("aborted");
    },
  });
  assert.equal((await delayed.post()).status, 504);
});

test(
  "브라우저가 스트림을 닫으면 진행 중인 모델 요청도 중단한다",
  { timeout: 5000 },
  async (t) => {
    const disconnected = Promise.withResolvers();
    const { post } = await api(t, {
      request: async (_url, { signal }) =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                Buffer.from(
                  'data: {"choices":[{"delta":{"content":"처음"}}]}\n\n',
                ),
              );
              signal.addEventListener("abort", () => {
                controller.error(new Error("client closed"));
                disconnected.resolve(signal.reason);
              });
            },
          }),
        ),
    });
    const response = await post();
    const reader = response.body.getReader();
    assert.equal((await reader.read()).done, false);
    await reader.cancel();
    assert.equal(await disconnected.promise, "disconnected");
  },
);
