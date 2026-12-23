// Run with Playwright and Chrome. Advance only the scenario clock, without UI input.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:810}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const base = Date.now();
      Date.now = () => base + (window.seconds || 0)*1000;
    });
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href+'?autoplay');
    page.setDefaultTimeout(3000);
    const pointer = await page.waitForSelector('.demo-pointer');
    async function check(seconds,selector,pattern){
      await page.evaluate(t=>window.seconds=t,seconds);
      await page.waitForFunction(t=>window.projectMeeting.time===Math.min(300,t),seconds);
      await page.waitForFunction(([selector,pattern])=>{
        const el=document.querySelector(selector);
        return el && el.offsetWidth && el.innerText.includes(pattern);
      },[selector,pattern]);
      assert(await page.evaluate(()=>{
        const desk=document.querySelector('.demo-desk');
        return !desk || (desk.clientHeight>0 && desk.scrollHeight<=desk.clientHeight+1 &&
          document.querySelectorAll('.room-transcript>div:last-child').length===1);
      }), 'Check scene at '+seconds+'s');
      assert(await pointer.evaluate(el=>el.isConnected && getComputedStyle(el).opacity==='1'));
    }
    await check(2,'.room-link.demo-target','프로젝트 회의');
    await check(3,'.call-status','미리보기');
    await check(5,'.call-status','프론트엔드 음성 연결 중');
    await check(18,'.room-transcript','주문 요청이 하나 더');
    await check(24,'.ai-log','기존 주문 #381');
    assert.doesNotMatch(await page.locator('.ai-log').innerText(),/백엔드/);
    await check(27,'.ai-log','백엔드');
    await check(30,'.call-status','프론트엔드 음성 연결 중 · 백엔드 미리보기');
    await check(39,'.ai-log','지난주 주문 회의');
    assert.equal(await page.locator('.demo-source[open]').count(),0);
    await check(42,'.demo-source[open]','다시 보낸 거예요');
    assert.equal(await page.locator('.demo-desk').count(),0);
    assert.equal(await page.locator('.ai-insert').count(),0);
    await check(49,'.demo-desk[data-mode=MCP]','a71ec94');
    await check(55,'.call-status','백엔드 음성 연결 중');
    await check(86,'.call-status','프론트엔드 미리보기');
    await check(92,'.call-status','프론트엔드 음성 연결 중');
    await check(103,'.ai-log','중복 주문 테스트');
    await check(114,'.dd-chart','80%');
    await check(134,'.dd-chart','7,500');
    await check(157,'.demo-desk','186명');
    await check(174,'.demo-desk','노출 이벤트');
    await check(178,'.room-link','프로젝트 회의');
    await check(179.6,'.demo-target','제주 여행');
    await check(180,'.ai-log','제주 여행');
    await check(186,'.share-stage','화면 공유');
    await check(211,'.demo-desk[data-mode=AGENT]','2 / 5');
    await check(219,'.demo-desk','14시 30분');
    await check(231,'.minutes-document','제주 여행');
    await check(274,'.demo-desk','10,000원');
    await check(289,'.demo-desk','4표');
    await check(300,'.minutes-document','돌담집');
    await check(310,'.ai-log','4만 4천 원');
    assert.deepEqual(errors,[]);
    console.log('Autoplay OK');
  } finally { await browser.close(); }
})();
