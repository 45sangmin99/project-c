import { createRequire } from 'node:module'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gateway } from './gateway.mjs'
import { database, issue, Rooms } from './rooms.mjs'
import { provider } from './files.mjs'

// The disposable CI runner alone has the browser dependency and loopback certificate.
test('invite to result through the browser, including a VS Code terminal', {
  skip:process.env.SPHINX_BROWSER_TEST !== 'yes', timeout:150000,
}, async () => {
  const {chromium} = createRequire(process.env.RUNNER_TEMP + '/package.json')('playwright-core')
  const db = database(':memory:')
  const rooms = new Rooms(provider,db,':memory:')
  const site = 'http://127.0.0.1:3000'
  const origin = 'https://127.0.0.1:9443'
  const service = gateway({rooms,site,origin,key:readFileSync(process.env.TEST_KEY),cert:readFileSync(process.env.TEST_CERT)})
  service.listen(9443,'127.0.0.1')
  await once(service,'listening')
  const browser = await chromium.launch({channel:'chrome',args:['--ignore-certificate-errors-spki-list=' + process.env.TEST_SPKI]})
  const page = await browser.newPage({viewport:{width:1550,height:980}})
  page.setDefaultTimeout(25000)
  const button = name => page.getByRole('button',{name,exact:true})
  const check = async label => {
    const alert = await page.getByRole('alert').allTextContents()
    console.log(label,alert.filter(t=>t.includes('작업')||t.includes('제출')).map(t=>t.slice(0,80)))
  }
  try {
    await page.goto(site)
    await page.getByRole('link',{name:'문제 풀기',exact:true}).first().click()
    await page.waitForURL('**/problems')
    await page.reload()
    await page.goto(site + '/sandbox')
    await page.getByLabel('일회용 초대 코드').fill(issue(db))
    await button('인증하고 문제 선택하기').click()
    await page.waitForURL('**/problems')
    await page.goto(site + '/problems/musinsa-size')
    await page.getByRole('link',{name:'개인 작업 공간에서 시작'}).click()
    await button('VS Code 열기').waitFor()
    const [first] = rooms.sessions.values()
    const original = first.target.cid
    await page.reload()
    await button('VS Code 열기').waitFor()
    assert.equal(first.target.cid,original)
    console.log('Invitation, task selection and refresh passed')
    const [ide] = await Promise.all([page.waitForEvent('popup'),button('VS Code 열기').click()])
    ide.on('response',r => {if (r.status()>=400) console.log('IDE HTTP',r.status(),r.request().resourceType(),new URL(r.url()).pathname.split('/').pop().replace(/[a-zA-Z0-9_-]{24,}/g,'...').slice(0,80))})
    let connected = false
    ide.on('websocket',ws=>ws.on('framereceived',()=>{connected=true}))
    const frame = ide.frameLocator('iframe[title="VS Code"]')
    await frame.locator('.monaco-workbench').first().waitFor({timeout:45000})
    await ide.bringToFront()
    // Code Server can ask for workspace trust asynchronously. Only the CI catalog is used here.
    const dialog = frame.locator('.monaco-dialog-modal-block:visible').first()
    async function handleDialog() {
      if (!await dialog.isVisible()) return
      const options = dialog.locator('.monaco-button')
      const labels = await options.allTextContents()
      console.log('Editor question',labels.map(text=>text.slice(0,60)))
      const accept = labels.findIndex(text=>/trust the authors|yes,? i trust|trust folder|작성자를 신뢰/i.test(text))
      if (accept >= 0) await options.nth(accept).click()
      else await ide.keyboard.press('Escape')
      await dialog.waitFor({state:'hidden',timeout:5000})
    }
    await dialog.waitFor({timeout:3500}).catch(()=>{})
    await handleDialog()
    await frame.locator('.monaco-workbench').first().click({position:{x:40,y:70}})
    await ide.keyboard.press('Control+Shift+Backquote')
    const terminal = frame.locator('.terminal-wrapper .xterm, .terminal-instance .xterm').first()
    await terminal.waitFor({timeout:20000})
    // A terminal panel can be visible before the remote PTY takes keyboard input.
    const written = async () => (await rooms.snapshot(first)).some(f=>f.name==='main.py' && f.text==='print(42)')
    for(let attempt=0;attempt<3;attempt++){
      await handleDialog()
      await terminal.click({timeout:4000}).catch(async ()=>{
        await handleDialog()
        await terminal.click({timeout:5000})
      })
      await ide.keyboard.press('Control+c')
      await ide.keyboard.type('printf "print(42)" > /workspace/main.py && python3 /workspace/main.py',{delay:35})
      await ide.keyboard.press('Enter')
      for (let i=0;i<8 && !await written();i++) await new Promise(done=>setTimeout(done,400))
      if (await written()) break
      console.log('Waiting for remote shell', {connected, dialogs:await frame.getByRole('dialog').count(), terminalFocused:await frame.locator('.xterm.focus').count()})
    }
    assert.ok(await written(), 'Terminal write missing')
    assert.ok(connected)
    console.log('Authenticated WebSocket and terminal write passed')
    await page.bringToFront()
    await button('제출 파일 확인하기').click()
    await button('제출하기').click()
    await page.waitForURL('**/questions')
    assert.equal((await provider.list()).length,0)
    await page.locator('textarea').first().fill('검증용 응답')
    await button('답변 제출하기').click()
    await page.waitForURL(/\/result/)
    await page.getByText('main.py',{exact:true}).first().click()
    await page.getByText('print(42)',{exact:true}).first().waitFor()
    await page.getByText('검증용 응답',{exact:true}).waitFor()
    console.log('Submission, cleanup, questions and result passed')
  } catch(e) {
    await check('Browser test failed')
    throw e
  } finally {
    await browser.close()
    service.close()
    for (const session of rooms.sessions.values()) if (session.target) {await provider.stop(session.target.cid);await provider.removeFiles(session.id)}
  }
})
