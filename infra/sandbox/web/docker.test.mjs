import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { provider } from './files.mjs'
import { database, issue, Rooms } from './rooms.mjs'
import { gateway } from './gateway.mjs'

test('three real IDEs, TLS, terminal commands, recovery and cleanup', {skip:process.env.SPHINX_DOCKER_TEST !== 'yes'}, async () => {
  const db = database(':memory:')
  const rooms = new Rooms(provider, db, ':memory:')
  const site = 'https://sphinxjudge.duckdns.org'
  const origin = 'https://127.0.0.1:9443'
  const service = gateway({rooms, site, origin, key:readFileSync(process.env.TEST_KEY), cert:readFileSync(process.env.TEST_CERT)})
  const run = (s,...cmd) => execFileSync('docker',['exec',s.target.cid,...cmd],{encoding:'utf8'}).trim()
  const login = () => rooms.authenticate(rooms.redeem(issue(db)).key)
  const [a,b,c,d] = Array.from({length:4},login)
  const start = (s,problem) => rooms.run(s,'start',{problem})
  service.listen(9443,'127.0.0.1')
  await once(service,'listening')
  try {
    assert.equal((await fetch(origin + '/session/start',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:'{}'})).status,401)
    assert.equal((await fetch(origin + '/session/start',{method:'OPTIONS',headers:{origin:'https://example.org'}})).status,403)
    const results = await Promise.allSettled([start(a,'1001'),start(b,'game-ops'),start(c,'musinsa')])
    for (const result of results) if(result.status === 'rejected') throw result.reason
    const first = await start(a,'1001')
    assert.equal(first.id,a.id)
    assert.equal((await provider.list()).length,3)
    await assert.rejects(start(d,'1002'),{status:409})
    assert.equal(run(a,'id','-u'),'1000')
    assert.equal(run(a,'pwd'),'/workspace')
    assert.equal(run(a,'cat','/sys/fs/cgroup/memory.max'),'4294967296')
    assert.equal(run(a,'cat','/sys/fs/cgroup/memory.swap.max'),'0')
    assert.equal(run(a,'cat','/sys/fs/cgroup/pids.max'),'256')
    assert.ok(run(a,'codex','--version').includes('codex'))
    assert.ok(run(a,'python3','--version').startsWith('Python'))
    assert.ok(run(a,'cat','data/calendars.csv').includes('member,start,end'))
    assert.ok(run(b,'cat','문제 설명.md').length > 30)
    assert.equal(run(c,'cat','README.md'),'')
    run(a,'sh','-ec','test ! -S /var/run/docker.sock && test ! -w data/calendars.csv && ! rm -f data/calendars.csv')
    run(a,'sh','-ec','mkdir -p ~/.codex; echo marker > ~/.codex/auth.json; ln -s ~/.codex/auth.json leaked.txt; ln -s ~/.codex linked; echo marker > .env; python3 -c "print(18+24)" > solution.md')
    const {ticket} = await rooms.run(a,'ticket',first)
    const open = () => fetch(origin + '/open',{method:'POST',redirect:'manual',headers:{origin:site},body:new URLSearchParams({ticket})})
    const response = await open()
    assert.equal(response.status,303)
    assert.equal((await open()).status,401)
    const cookie = response.headers.get('set-cookie').split(';')[0]
    const url = origin + '/w/' + first.id + '/'
    assert.equal((await fetch(url)).status,401)
    assert.equal((await fetch(origin + '/w/' + b.id + '/', {headers:{cookie}})).status,401)
    const ide = await fetch(url + '?folder=/workspace',{headers:{cookie},redirect:'manual'})
    assert.equal(ide.status,200)
    assert.match(await ide.text(),/workbench|code-server/)
    const ws = new WebSocket(url.replace('https','wss'))
    await new Promise((resolve,reject) => {ws.onerror=resolve;ws.onopen=()=>reject(Error('unauthorized WS'))})
    const preview = await rooms.run(a,'preview',first)
    assert.deepEqual(preview.files.filter(f => f.text.trim()),[{name:'solution.md',text:'42\n'}])
    await rooms.run(a,'confirm',{id:a.id, version:preview.version})
    assert.equal((await fetch(url,{headers:{cookie}})).status,401)
    await start(d,'1002')
    run(d,'sh','-ec','test ! -f ~/.codex/auth.json && test ! -e .env && test ! -s solution.md && test -f data/orders.csv')
  } finally {
    service.close()
    for(const s of [a,b,c,d]) if(s.target) {await provider.stop(s.target.cid);await provider.removeFiles(s.id)}
    assert.equal((await provider.list()).length,0)
  }
})
