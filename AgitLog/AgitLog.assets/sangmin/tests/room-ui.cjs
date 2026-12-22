// From a checkout with Playwright and Chrome: node tests/room-ui.cjs
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const url = pathToFileURL(path.resolve(__dirname, "../index.html")).href;
const parts = [
  ".live-record",
  ".live-record header",
  ".room-transcript",
  ".room-identity",
  ".ai-log",
  ".ai-bottom",
  ".server-compose",
];
async function check(page, room, width) {
  await page.goto(url + "#/server/" + room);
  const ai = page.locator("#nook-ai");
  await ai.locator(".room-transcript div").last().waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await ai.locator(".room-starters button").count(), 3);
  assert.equal(await ai.locator(".live-record").count(), 1);
  const layout = async () =>
    ai.evaluate(
      (panel, parts) =>
        parts.map((sel) => {
          const el = panel.querySelector(sel),
            { x, y, width, height } = el.getBoundingClientRect();
          return [
            sel,
            ...[x, y, width, height].map(Math.round),
            getComputedStyle(el).fontSize,
          ];
        }),
      parts,
    );
  const initial = await layout();
  assert(
    initial.every(
      ([, x, y, w, h]) =>
        x >= -1 && w > 0 && h > 0 && x + w <= width + 1 && y + h <= 811,
    ),
    JSON.stringify(initial),
  );
  const log = ai.locator(".room-transcript"),
    jump = ai.locator(".transcript-jump");
  const atEnd = () =>
    log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 3);
  assert(await atEnd());
  await jump.click();
  assert.equal(await log.evaluate((el) => el.scrollTop), 0);
  await jump.click();
  assert(await atEnd());
  await ai.locator(".room-starters button").nth(1).click();
  const citation = ai.locator(".transcript-sources button").first();
  await citation.waitFor();
  if (width < 1150) {
    await ai.locator(".transcript-fold").click();
    assert(await log.isHidden());
  }
  await citation.click();
  await log.locator(".source-active").waitFor();
  assert(await log.isVisible());
  const replied = await layout();
  const input = ai.locator("textarea");
  const send = async (text) => {
    await input.fill(text);
    await input.press("Enter");
  };
  if (room === "room-0") {
    await send("방금 그 장면 다시 보여 줘");
    await ai.locator(".raon-replay video").waitFor();
    await page.getByRole("button", { name: "증칼 음성 채널" }).click();
    await ai.locator(".live-record").waitFor();
  } else {
    await ai.getByText(/오늘 저녁 8시까지 3쪽/).last().waitFor();
    await ai.getByRole("button", { name: "왜 중앙값으로 바꿨어?" }).click();
    await ai.locator(".ai-log").getByText(/가운데 두 명/).waitFor();
    await ai.getByRole("button", { name: "회의 요약해 줘" }).click();
    await ai.locator(".room-timeline").waitFor();
    await page.locator('[data-tab="doc-0"]').click();
    await page.locator(".jeju-paper").waitFor();
  }
  return { initial, replied };
}
(async () => {
  const browser = await chromium.launch({ channel: "chrome" }),
    errors = [];
  try {
    for (const width of [1440, 1080]) {
      const page = await browser.newPage({ viewport: { width, height: 810 } });
      page.setDefaultTimeout(4200);
      page.on("pageerror", (e) => errors.push(e.message));
      const assignment = await check(page, "room-6", width);
      const game = await check(page, "room-0", width);
      assert.deepEqual(game, assignment);
      await page.goto(url + "#/server/room-6");
      await page.locator(".room-starters").waitFor();
      assert.equal(await page.locator(".live-record").count(), 1);
      await page.close();
      console.log(width, "OK");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
