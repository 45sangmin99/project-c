// Advance only the scenario clock, without input, and check every widget fits.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    for(const [width,height] of [[1440,810],[1280,720]]){
      const page=await browser.newPage({viewport:{width,height}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{const base=Date.now();Date.now=()=>base+(window.seconds||0)*1000});
      await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href+'?autoplay');
      page.setDefaultTimeout(3000);
      await page.waitForSelector('.demo-pointer');
      for(const [seconds,pattern] of [[11,'예약을 놓친 이유'],[14,'무엇부터 만들까요?'],[19,'알림은 언제 보낼까요?'],[23,'예산보다 140,000원 많아요'],[27,'52,000원 남아요'],[41,'검수는 하루면'],[44,'사람별'],[51,'예약 알림이 생겼어요'],[55,'디자인 팀 확인 기다리는 중'],[56,'장표 추가 요청'],[56.4,'이 장표를 넣을까요?'],[56.8,'승인했어요'],[57,'같은 시각, 디자인 방'],[58,'이번 주 회의에도 알릴까요?'],[59,'이번 주 회의에 보냈어요'],[60,'확인 필요'],
        [66,'Alex에게만'],[75,'시안을 기다리기'],[82,'검수 기간'],[86,'디자인 팀에 다시 묻지 않았어요'],[96,'팀에 공유'],[104,'사용자 조사 보고서'],[110,'오늘 회의 정리'],[114,'저장하기 전에 확인해 주세요'],[118,'회의록을 저장했어요']]){
        await page.evaluate(t=>window.seconds=t,seconds);
        await page.waitForFunction(([t,pattern])=>Math.abs(window.projectMeeting.time-t)<.01 && document.querySelector('.board')?.innerText.includes(pattern),[seconds,pattern]);
        // Skip to the end of every effect, then measure.
        await page.evaluate(()=>{for(const a of document.getAnimations())if(a.effect.getComputedTiming().iterations!==Infinity)a.finish()});
        const clipped=await page.evaluate(()=>['.bd-widget','.bd-kanban','.bd-main','.bd-rows','.bd-view','.bd-page','.bd-tabs','.rl-feed','.mn-side','.bd-side','.bd-top'].filter(s=>{
          const el=document.querySelector(s);return el && el.scrollHeight>el.clientHeight+8;}));
        assert.deepEqual(clipped,[],width+'px at '+seconds+'s');
      }
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(width,'OK');
    }
  } finally {await browser.close()}
})();
