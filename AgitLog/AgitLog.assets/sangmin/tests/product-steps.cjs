const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(3000);
    await page.goto(pathToFileURL(path.resolve(__dirname,'../../../AgitLog.html')).href+'#7');
    const room=page.frameLocator('#s16 iframe');
    await room.locator('.room-transcript').waitFor();
    const stable=['.server-rail','.server-sidebar','.room-transcript','.ai-log','#chat-panel'];
    const nodes=await Promise.all(stable.map(s=>room.locator(s).elementHandle()));
    for(const dir of [1,-1]){
      for(let i=dir>0?1:19;i>=0&&i<=20;i+=dir){
        await page.keyboard.press(dir>0?'ArrowRight':'ArrowLeft');
        await page.waitForFunction(n=>document.querySelector('#s16').dataset.shown===String(n),i);
        const backend=i>=4&&i<=10;
        const notes=[5,9,12].includes(i);
        await room.locator('.live-record header small').filter({hasText:backend?'백엔드':'프론트엔드'}).waitFor();
        await room.locator('.minutes-document').waitFor({state:notes?'visible':'hidden'});
        await page.waitForTimeout(75);
        const result=await room.locator('body').evaluate(b=>({
          step:window.productDemo.step,
          draft:b.querySelector('#nook-ai textarea').value,
          turns:b.querySelectorAll('.ai-turn').length,
          log:b.querySelector('.room-transcript').textContent,
          chat:b.querySelector('#chat-panel').textContent
        }));
        assert.equal(result.step,i);
        assert.equal(Boolean(result.draft),[6,13].includes(i));
        assert.equal(result.turns,await room.locator('body').evaluate(()=>window.productDemo.turns.length));
        assert.ok(result.log.includes(backend?'주문 API':'포스터 체험'));
        assert.ok(result.chat.includes(backend?'리팩토링':'랜딩페이지'));
        for(const [k,node] of nodes.entries())assert.ok(await node.evaluate(n=>n.isConnected),stable[k]+' remounted at '+i);
      }
    }
    for(const type of ['.chat-tabs button','.voice-channel']){
      for(const name of ['백엔드','프론트엔드']){
        await room.locator(type).filter({hasText:name}).click();
        await room.locator('.live-record header small').filter({hasText:name}).waitFor();
        assert.ok(await room.locator('.voice-channel').first().innerText().then(t=>t.includes('프론트엔드')));
        for(const node of nodes)assert.ok(await node.evaluate(n=>n.isConnected));
      }
    }
    assert.deepEqual(errors,[]);
    console.log('21 steps forward and back, retained native room nodes');
  }finally{await browser.close()}
})();
