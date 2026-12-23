const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      const start=Date.now();
      window.shift=0;
      Date.now=()=>start+window.shift;
    });
    await page.goto(pathToFileURL(path.resolve(__dirname,'../../../AgitLog.html')).href+'#6');
    const frame=await (await page.waitForSelector('iframe[src*="guided"]')).contentFrame();
    await frame.waitForFunction(()=>window.projectMeeting?.auto);
    const time=()=>frame.evaluate(()=>window.projectMeeting.time);
    async function hold(at){
      await frame.evaluate(()=>window.shift+=600000);
      await page.waitForTimeout(300);
      assert.equal(await time(),at);
      assert(page.url().endsWith('#6'));
    }
    async function step(key,at){
      const before=await time();
      await page.keyboard.press(key);
      await frame.waitForFunction(t=>window.projectMeeting.time!==t,before);
      if(at!==undefined)assert.equal(await time(),at);
    }
    await hold(0);
    await frame.evaluate(()=>{
      window.trace=[];
      const pointer=document.querySelector('.demo-pointer');
      for(const event of ['transitionrun','transitionend','animationstart']){
        pointer.addEventListener(event,e=>window.trace.push([event,window.projectMeeting.time,
          !!document.querySelector('.room-link.demo-target'),e.animationName]));
      }
    });
    await page.keyboard.press('ArrowRight');
    await frame.waitForFunction(()=>window.projectMeeting.time===2.4);
    const trace=await frame.evaluate(()=>window.trace);
    assert.deepEqual(trace.map(row=>row[0]).slice(0,3),['transitionrun','transitionend','animationstart']);
    assert.deepEqual(trace[2],['animationstart',0,true,'demo-click']);
    await frame.waitForSelector('.ai-log');
    await step('ArrowRight',4.6);
    await hold(4.6);
    assert.equal(await frame.locator('.ai-turn').count(),0);
    for(const at of [6,10,16])await step('Space',at);
    await hold(16);
    assert.match(await frame.locator('.room-transcript').innerText(),/주문 요청이 하나 더/);
    assert.equal(await frame.locator('.ai-turn').count(),0);
    await frame.locator('.room-transcript').focus();
    await step('Space',18);
    assert.equal(await frame.locator('.ai-bottom textarea').inputValue(),'방금 주문 두 건 들어갔어?');
    await step('PageDown',20);
    await step('PageUp',18);
    await step('PageDown',20);
    await step('ArrowRight',23);
    await step('ArrowRight',24);
    await hold(24);
    assert.match(await frame.locator('.ai-log').innerText(),/기존 주문 #381/);
    assert.doesNotMatch(await frame.locator('.ai-log').innerText(),/백엔드/);
    await step('Space',27);
    await hold(27);
    assert.equal(await frame.locator('.demo-desk').count(),0);
    assert.match(await frame.locator('.ai-log').innerText(),/백엔드/);
    assert.equal(await frame.locator('.ai-insert').count(),0);
    await step('ArrowRight',30);
    for(let i=0;i<100 && await time()<300;i++){
      await step('PageDown');
      if([40,84,133,178,180,218,282].includes(await time()))await hold(await time());
    }
    await hold(300);
    await frame.getByText('제주 여행 일정 확정',{exact:true}).waitFor();
    await page.keyboard.press('ArrowRight');
    await page.waitForURL('**#7');
    assert.deepEqual(errors,[]);
    console.log('Guided OK');
  } finally {await browser.close()}
})();
