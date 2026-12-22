const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:810}});
 page.setDefaultTimeout(12000);
 const errors=[];
 page.on('pageerror',e=>console.log(e.message) || errors.push(e.message));
 await page.addInitScript(()=>{const now=Date.now;window.offset=0;Date.now=()=>now()+window.offset});
 await page.goto(pathToFileURL(path.resolve(__dirname,'../../../AgitLog.html')).href+'#5');
 const f=page.frameLocator('iframe'),ai=f.locator('#nook-ai'),input=ai.locator('textarea');
 const send=async q=>{await input.fill(q);await input.press('Enter')};
 const advance=async seconds=>f.locator('body').evaluate((_,n)=>window.offset=n*1000,seconds);
 await ai.locator('.room-starters button').first().click();
 await ai.locator('.room-timeline').waitFor();
 await advance(60);
 await ai.getByRole('button',{name:'왜 중앙값으로 바꿨어?'}).click();
 await ai.locator('.ai-log').getByText(/가운데 두 명/).waitFor();
 await ai.locator('.transcript-sources button').filter({hasText:'Lily 00:24:00'}).last().click();
 await ai.locator('.source-active').filter({hasText:'중앙값'}).waitFor();
 await advance(100);
 await send('설문 원본에서 2시간 넘는 사람은 몇 명이야?');
 await ai.locator('.ai-log').getByText(/131분, 140분, 160분/).waitFor();
 await ai.getByRole('button',{name:/csv 열기/}).click();
 assert.equal(await f.locator('.survey-preview li').count(),32);
 await f.getByRole('button',{name:'닫기',exact:true}).click();
 await advance(155);
 await send('2시간 넘는 응답을 빼면 평균은?');
 await ai.locator('.ai-log').getByText(/38.1분/).waitFor();
 await advance(195);
 await send('내가 할 일은?');
 await ai.locator('.ai-log').getByText(/오늘 저녁 8시까지 3쪽/).last().waitFor();
 await f.locator('[data-tab="doc-0"]').click();
 const task=f.locator('.minutes-task').filter({hasText:'Alex'});
 await task.waitFor();
 assert(!(await task.innerText()).includes('32명'));
 await advance(258);
 await task.filter({hasText:'32명'}).waitFor();
 await send('방금 추가 요청은?');
 await ai.locator('.ai-log').getByText(/마감은 그대로/).waitFor();
 await advance(300);
 assert.deepEqual(errors,[]);
 console.log('5-minute flow OK');
 }finally{await browser.close()}
})()
