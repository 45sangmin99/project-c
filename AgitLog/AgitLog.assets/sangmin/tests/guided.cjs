// The deck's demo: one key moves one beat, and the widgets stay usable by mouse.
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
    await page.goto(pathToFileURL(path.resolve(__dirname,'../../../AgitLog.html')).href+'#9');
    const frame=await (await page.waitForSelector('iframe[src*="guided"]')).contentFrame();
    await frame.waitForFunction(()=>window.projectMeeting?.auto);
    const time=()=>frame.evaluate(()=>window.projectMeeting.time);
    const text=selector=>frame.locator(selector).innerText();
    const state=id=>frame.locator('[data-decision='+id+']').getAttribute('data-state');
    const column=id=>frame.locator('[data-decision='+id+']').getAttribute('data-column');
    const tool=()=>frame.locator('.board').getAttribute('data-tool');
    async function go(at,key='ArrowRight'){
      for(let i=0;i<25 && await time()!==at;i++){
        const before=await time();
        await page.keyboard.press(key);
        await frame.waitForFunction(t=>window.projectMeeting.time!==t && ![56.8,59,94].includes(window.projectMeeting.time),before);
        await page.waitForTimeout(60);
      }
      assert.equal(await time(),at);
    }
    // Entering the room shows its chat. The live talk appears only in the call's side panel.
    await go(2.4);
    assert(await frame.locator('.server-content').isVisible());
    assert(!await frame.locator('.live-record').isVisible());
    await go(4.6);
    assert(await frame.locator('.bd-side').isVisible());
    // Small talk stays out of the decisions.
    await go(11);
    assert.equal(await frame.locator('.bd-line.off').count(),2);
    assert.deepEqual([await frame.locator('[data-decision]').count(),await column('pay'),await column('alarm')],[2,'제안','제안']);
    // Alex mentions the research, so the report opens at that passage.
    assert.equal(await tool(),'report');
    assert.match(await text('.bd-report mark'),/예약 시간을 놓쳤어요/);
    // People confirm. Odin only gathers the votes, beside the talk.
    await go(14);
    assert.equal(await tool(),'report');
    await frame.locator('[data-option=pay]').click();
    await frame.locator('.gu-first .bd-confirm').click();
    assert.equal(await column('pay'),'확정');
    await go(17);
    assert.deepEqual([await column('alarm'),await column('pay')],['확정','제안']);
    await go(19);
    const when=frame.locator('[data-part=when] button');
    await when.first().click();
    assert.match(await text('.gu-push'),/내일 오후 3시/);
    // The sheet multiplies by the number of times picked in the card.
    await go(23);
    assert.equal(await tool(),'sheet');
    const total=()=>text('[data-row=sum] td:last-child'), left=()=>text('[data-row=left]');
    assert.equal(await total(),'120,000');
    await when.nth(1).click();
    assert.equal(await total(),'240,000');
    assert.match(await left(),/초과[\s\S]*140,000/);
    // Numbers can be edited, and typing does not move the slide.
    const price=frame.locator('[data-row=none] input').nth(1);
    await price.fill('');
    await price.pressSequentially('8');
    await page.keyboard.press('ArrowRight');
    assert.equal(await time(),23);
    assert.match(await left(),/남는 돈[\s\S]*4,000/);
    await price.fill('20');
    await page.keyboard.press('Enter');
    // A calculation starts as temporary. A person can keep it as a file.
    assert.match(await text('.bd-tabs .sheet'),/알림 비용 계산[\s\S]*임시/);
    await frame.locator('.bd-keep button').nth(1).click();
    assert.match(await text('.bd-tabs .sheet'),/^알림 비용.xlsx$/);
    await frame.locator('.bd-keep button').first().click();
    // Sending pushes to people with the app brings it back under the budget.
    await go(27);
    assert.equal(await total(),'48,000');
    assert.match(await text('.bd-verdict'),/52,000원 남아요/);
    await when.nth(1).click();
    await go(30);assert.equal(await state('ship'),'제안');
    await go(33);assert.equal(await column('ship'),'보류');
    // A person can move a card. The next beat returns to the script.
    await frame.locator('[data-decision=ship]').dragTo(frame.locator('[data-column=확정]').first());
    assert.equal(await column('ship'),'확정');
    assert.match(await text('[data-decision=ship]'),/Alex가 옮김/);
    // Lily mutes and types. Typed words look different from dictated ones and still move the board.
    await go(35);
    assert.match(await text('.bd-line:last-child .bd-kind'),/메시지/);
    assert.match(await text('.bd-dictation'),/Lily 마이크 꺼짐/);
    await go(41);
    assert.equal(await frame.locator('.bd-line.sent[data-who=Lily]:not(.off) p',{hasText:/수요일|하루면/}).count(),2);
    assert.match(await text('.bd-line.voice >> nth=-1'),/시안은 언제 나와/);
    assert.equal(await column('mock'),'확정');
    // Dragging the mockup recalculates only the work that depends on it.
    await go(44);
    const bar=frame.locator('.bd-bar.mock'), box=await bar.boundingBox();
    const unit=box.width/6;
    await page.waitForTimeout(700);
    await page.mouse.move(box.x+box.width-8,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.x+unit*10,box.y+box.height/2,{steps:6});
    await page.mouse.up();
    assert.deepEqual([await state('screen'),await column('screen'),await column('ship')],['막힘','다시 정하기','다시 정하기']);
    assert.equal(await state('server'),'확정');
    assert.deepEqual(await frame.locator('.bd-bar.moved').evaluateAll(els=>els.map(e=>e.dataset.task).sort()),['screen','ship','test']);
    // The next beat returns to the script.
    await go(51);
    assert.equal(await tool(),'doc');
    assert.equal(await frame.locator('.bd-tabs .doc.temp').count(),0);
    assert.equal(await state('screen'),'확정');
    // Odin's writing is marked while it happens, and not again when a person comes back to the file.
    assert.match(await text('.ai-status'),/Odin이 공지를 쓰는 중/);
    assert(await frame.locator('.ai-typing').count()>2);
    await frame.locator('.bd-tabs .schedule').click();
    await frame.locator('.bd-tabs .doc').click();
    assert.equal(await frame.locator('.ai-typing,.ai-status').count(),0);
    assert.equal(await text('.bd-page [data-date=ship]'),'금요일 오후');
    // The answer given in the generated card reaches the document.
    assert.equal(await text('.bd-page [data-date=remind]'),'하루 전');
    // A pinned tool stays while the talk moves on. Odin offers the next one.
    await frame.locator('.bd-tabs .pin').click();
    await go(55);
    assert.equal(await tool(),'doc');
    await frame.locator('.bd-tabs .offer').click();
    assert.equal(await tool(),'slides');
    // The slides belong to the design team, so Odin only proposes. The room sees that it is waiting.
    assert.match(await text('.bd-owner'),/디자인 팀 관리/);
    assert.match(await text('.bd-review'),/기다리는 중/);
    assert.equal(await frame.locator('.bd-frame.proposal').count(),1);
    // The design room is not interrupted: a quiet row, opened when Chris chooses.
    await go(56);
    assert.equal(await frame.locator('.rl-review').count(),0);
    await frame.locator('.rl-quiet').click();
    await frame.locator('.rl-review input').fill('곧 예약 알림이 갑니다');
    await page.keyboard.press('Enter');
    assert.match(await text('.rl-slide'),/곧 예약 알림이 갑니다/);
    assert.doesNotMatch(await text('.rl-window.to'),/승인했어요/);
    await frame.locator('.rl-approve').click();
    assert.match(await text('.rl-window.to'),/승인했어요/);
    // The design room asks Chris first. Nothing reaches the other room until it is sent.
    await go(58);
    assert.match(await text('.rl-ask'),/이번 주 회의에도 알릴까요/);
    assert.equal(await frame.locator('.rl-window.to .bd-line.away').count(),0);
    await frame.locator('.rl-skip').click();
    assert.match(await text('.rl-ask'),/보내지 않았어요/);
    assert.equal(await frame.locator('.rl-window.to .bd-line.away').count(),0);
    // One late mockup reaches the schedule, the notice and the slides.
    await go(60);
    assert.equal(await frame.locator('.rl-stage').count(),0);
    assert.match(await text('.bd-line.sent.away'),/디자인 방에서[\s\S]*금요일에나/);
    assert.equal(await tool(),'sync');
    assert.equal(await state('screen'),'막힘');
    assert.match(await text('.bd-pane.doc [data-date=ship]'),/다음 주 화요일 오후[\s\S]*확인 필요/);
    // The approved brochure is left alone until the team decides.
    assert.match(await text('.bd-pane.slides'),/정해지면 제안[\s\S]*곧 예약 알림이 갑니다[\s\S]*금요일 오후[\s\S]*다시 정하는 중/);
    assert.equal(await frame.locator('.bd-pane.schedule .bd-bar.moved').count(),3);
    await frame.locator('.bd-pane.doc button').click();
    assert.equal(await tool(),'doc');
    await go(66);
    assert.match(await text('.bd-thor'),/Alex에게만/);
    // The slider changes both plans.
    await go(75);
    await frame.locator('.bd-range').fill('7');
    assert.match(await text('[data-plan=wait]'),/다음 주 월요일 오전/);
    assert.match(await text('[data-plan=basic]'),/금요일 오후/);
    await go(80);
    assert.equal(await frame.locator('[data-part=mock]').inputValue(),'8');
    assert.equal(await frame.locator('[data-part=test]').count(),0);
    // Talking adds one control and keeps the value already set.
    await go(82);
    assert.deepEqual([await frame.locator('[data-part=mock]').inputValue(),await frame.locator('[data-part=test]').inputValue()],['8','1']);
    assert.match(await text('[data-plan=basic]'),/금요일 오전/);
    // The view comes from the JSON. An unregistered component is refused and the last good view stays.
    await frame.locator('.gu-status button').click();
    const json=frame.locator('.gu-json'), original=await json.inputValue();
    await json.fill(original.replace('시안이 나오는 때','시안 도착일').replace('"value":8','"value":6'));
    assert.match(await text('.gu-surface'),/시안 도착일/);
    assert.equal(await frame.locator('[data-part=mock]').inputValue(),'6');
    await json.fill(original.replace('"component":"Row"','"component":"Script"'));
    assert.match(await text('.gu-status'),/등록하지 않은 부품: Script/);
    assert.equal(await frame.locator('[data-plan]').count(),2);
    await json.fill('[');
    assert.match(await text('.gu-status'),/JSON 문법/);
    // Escape ends typing and leaves the call open.
    await page.keyboard.press('Escape');
    assert(await frame.locator('.board').isVisible());
    assert.equal(await frame.evaluate(()=>document.activeElement.tagName),'BODY');
    await go(86);
    assert.match(await text('[data-decision=ship]'),/금요일 오후/);
    assert.equal(await state('apply'),'확정');
    assert.equal(await frame.locator('.bd-date.late').count(),0);
    assert.equal(await text('.bd-pane.doc [data-date=apply]'),'다음 주 월요일 오전');
    await go(96);
    assert.match(await text('.bd-log.thor'),/금요일 배포를 지키려고/);
    // A private question never changes the team's screen until the person shares the answer.
    assert.match(await text('.bd-pane.slides'),/그대로[\s\S]*금요일 오후/);
    assert.equal(await tool(),'sync');
    assert.doesNotMatch(await text('.bd-stage'),/결정 이유|목요일에 화면 개발을 시작할 수 없음/);
    assert.equal(await frame.locator('.bd-log.thor .bd-chain li').count(),4);
    await frame.locator('.bd-share').click();
    assert.equal(await tool(),'chain');
    assert.match(await text('.bd-stage'),/Alex가 팀에 공유/);
    await frame.locator('.bd-nav button').first().click();
    // A typed message, spaces included, joins the feed without moving the slide.
    await frame.locator('.bd-box input').pressSequentially('검수 같이 하자');
    await page.keyboard.press('Enter');
    assert.match(await text('.bd-line:last-child'),/검수 같이 하자/);
    // A typed message and a line written down from the call are told apart.
    assert.match(await text('.bd-line.mine .bd-kind'),/메시지/);
    assert.match(await text('.bd-line.voice .bd-kind >> nth=0'),/음성/);
    await frame.locator('.bd-toggle').click();
    assert.equal(await frame.locator('.bd-side').count(),0);
    await frame.locator('.bd-toggle').click();
    assert.equal(await time(),96);
    await page.keyboard.press('PageUp');
    await frame.waitForFunction(()=>window.projectMeeting.time===86);
    await go(110);
    assert.match(await text('.bd-summary'),/오늘 회의 정리/);
    assert.deepEqual([await column('ship'),await frame.locator('[data-decision][data-column=확정]').count()],['보류',5]);
    assert.match(await text('[data-decision=mock] blockquote'),/금요일에나/);
    // Files stay. Temporary material goes away, and its result stays on the decision.
    const material=group=>frame.locator('.bd-materials .'+group+' li').evaluateAll(els=>els.map(e=>e.dataset.material));
    assert.deepEqual([await material('stay'),await material('gone')],[['report','schedule','doc','slides'],['sheet','options']]);
    await frame.locator('[data-material=options] button').click();
    assert.deepEqual(await material('gone'),['sheet']);
    assert.match(await text('[data-decision=alarm]'),/월 24,000원/);
    // Ending the call opens the minutes. They can be corrected, traced back, downloaded and saved.
    await go(114);
    const page_=()=>text('.mn-page');
    assert.match(await page_(),/한 달 24,000원/);
    assert.doesNotMatch(await page_(),/화장실|물 뜨러|왜 기본 화면으로/);
    const first=frame.locator('.mn-page .bd-type').first();
    await first.fill('예약 알림을 먼저 만든다.');
    await page.keyboard.press('Enter');
    await frame.locator('.mn-time',{hasText:'Chris'}).click();
    assert(await frame.locator('.bd-line[data-at="58"]').isVisible());
    const [file]=await Promise.all([page.waitForEvent('download'),frame.locator('.mn-file').click()]);
    assert.equal(file.suggestedFilename(),'이번 주 회의 회의록.md');
    const saved=require('node:fs').readFileSync(await file.path(),'utf8');
    assert.match(saved,/^# 이번 주 회의 회의록/);
    assert.match(saved,/- 예약 알림을 먼저 만든다\. \(Lily 12:16\)/);
    assert.match(saved,/- \[ \] Chris 화면 시안 전달 금요일 오후/);
    await go(118);
    assert.match(await text('.mn-side'),/회의록을 저장했어요/);
    assert.match(await page_(),/예약 알림을 먼저 만든다/);
    assert.match(await text('.bd-log'),/Alex가 회의록을 저장했어요/);
    await page.keyboard.press('ArrowRight');
    await page.waitForURL('**#10');
    assert.deepEqual(errors,[]);
    console.log('Guided OK');
  } finally {await browser.close()}
})();
