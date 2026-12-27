import test from 'node:test'
import assert from 'node:assert/strict'
import { seed, catalog, checkPath, validateSnapshot } from './catalog.mjs'
import { database, issue, Rooms } from './rooms.mjs'
import { tasks } from '../team/problems.mjs'

test('public and numeric tasks, shipped templates and language selection', () => {
  assert.ok(catalog.length >= 16)
  for (const id of [...catalog, ...tasks.map(row => row[0])]) {
    const spec = seed(id)
    for (const name of ['README.md','문제 설명.md','평가 기준.md']) assert.ok(spec.files.some(f => f.name === name), id)
    assert.ok(spec.files.some(f => !f.readOnly), id)
  }
  for (const name of ['Java','Kotlin','JavaScript','Python']) {
    const {files} = seed('musinsa', name)
    assert.equal(files.find(f => f.name === 'README.md').text, '')
    assert.ok(files.some(f => f.name.startsWith('src/')))
  }
  assert.throws(() => seed('musinsa','invalid'))
  assert.throws(() => seed('../etc'))
  assert.throws(() => seed('1011'))
  assert.ok(seed('1002').files.find(f=>f.name==='data/orders.csv').readOnly)
  assert.ok(seed('technology-advice').files.find(f=>f.name==='app/Models/Mission.php').text)
})

test('reject traversal, duplicate names, secrets, oversized archives and source replacement', () => {
  for (const path of ['../a','/tmp/x','a\\b','a//x','.env','.env.example','.ssh/id_rsa','auth.json','a/key.pem'])
    assert.throws(() => checkPath(path))
  const entry = {name:'a',text:'ok'}
  assert.throws(() => validateSnapshot([entry,entry],[]))
  assert.throws(() => validateSnapshot([entry],[{...entry,readOnly:true}]))
  assert.throws(() => validateSnapshot([{name:'a',text:'x'.repeat(2097152)}],[]))
  assert.throws(() => validateSnapshot([{name:'a',text:'{"access_token":"sensitive-test-value"}'}],[]))
})

function fixture() {
  let time = 1000
  const db = database(':memory:')
  const live = new Set()
  const provider = {
    slots:[0,1,2],
    async create(files, slot) {
      assert.ok(!live.has(slot))
      live.add(slot)
      return {cid:slot}
    },
    async removeFiles() {},
    async stop(slot) { live.delete(slot) },
    async snapshot() {return [{name:'solution.md',text:'saved'}]},
  }
  const rooms = new Rooms(provider, db, ':memory:', () => time)
  function invite() {
    const code = issue(db, time)
    const {key} = rooms.redeem(code)
    assert.throws(() => rooms.redeem(code))
    return rooms.authenticate(key)
  }
  return {rooms, db, live, provider, invite, advance:n => time += n * 60000}
}
test('atomic allocation, ownership, refresh, one-use IDE ticket, retry and exact submission', async () => {
  const {rooms,live,provider,invite,db} = fixture()
  const [a,b,c,d] = Array.from({length:4}, invite)
  const start = s => rooms.run(s,'start',{problem:'1003'})
  const [first, second] = await Promise.all([start(a),start(a),start(b),start(c)])
  assert.deepEqual(first,second)
  assert.equal(live.size,3)
  await assert.rejects(start(d), {status:409})
  await assert.rejects(rooms.run(b,'preview',first), {status:404})
  const {ticket} = await rooms.run(a,'ticket',first)
  const {cookie} = rooms.exchange(ticket)
  assert.throws(() => rooms.exchange(ticket))
  assert.throws(() => rooms.access(b.id,cookie))
  assert.equal(rooms.access(a.id,cookie),a)
  const original = provider.snapshot
  provider.snapshot = async () => { throw Error() }
  await assert.rejects(rooms.run(a,'preview',first))
  assert.equal(live.size,3)
  provider.snapshot = original
  const {version} = await rooms.run(a,'preview',first)
  assert.ok(db.prepare('SELECT id FROM records WHERE id=?').get(a.id))
  await assert.rejects(rooms.run(a,'confirm',{...first,version:'wrong'}),{status:412})
  provider.snapshot = async () => []
  await assert.rejects(rooms.run(a,'confirm',{...first,version}),{status:412})
  assert.equal(live.size,3)
  provider.snapshot = original
  await rooms.run(a,'confirm',{...first,version})
  await rooms.run(a,'confirm',{...first,version})
  assert.equal(live.size,2)
  assert.throws(() => rooms.access(a.id,cookie))
  await start(d)
  assert.equal(live.size,3)
})
test('idle timeout, saved recovery, expired invites and hard deadline',async () => {
  const {rooms,live,db,invite,advance} = fixture()
  const a = invite()
  const code = issue(db,1000)
  const first = await rooms.run(a,'start',{problem:'1001'})
  advance(31)
  assert.throws(() => rooms.redeem(code))
  await rooms.sweep()
  assert.equal(live.size,0)
  assert.equal((await rooms.run(a,'preview',first)).files[0].text,'saved')
  const b = invite()
  const short = await rooms.run(b,'start',{problem:'respaid'})
  advance(11)
  await rooms.sweep()
  assert.equal(live.size,0)
  assert.equal((await rooms.run(b,'status',short)).online,false)
})

test('a failed archive at expiry releases credentials but retains the private volume', async () => {
  const {rooms,provider,live,invite,advance} = fixture()
  const a = invite()
  let erased = false
  provider.removeFiles = async () => {erased = true}
  provider.snapshot = async () => {throw Error('storage unavailable')}
  await rooms.run(a,'start',{problem:'1001'})
  advance(31)
  await rooms.sweep()
  assert.equal(a.quarantined, true)
  assert.equal(live.size,0)
  assert.equal(erased,false)
})

test('manual end only closes after a saved copy and never grants another IDE ticket', async () => {
  const {rooms,provider,live,invite} = fixture()
  const user = invite()
  const room = await rooms.run(user,'start',{problem:'1003'})
  const original = provider.snapshot
  provider.snapshot = async () => {throw Error('write failed')}
  await assert.rejects(rooms.run(user,'end',room), {status:422})
  assert.equal(live.size,1)
  provider.snapshot = original
  assert.equal((await rooms.run(user,'end',room)).online,false)
  assert.equal(live.size,0)
  await assert.rejects(rooms.run(user,'ticket',room), {status:410})
  const saved = await rooms.run(user,'preview',room)
  assert.equal(saved.files[0].text,'saved')
  assert.ok((await rooms.run(user,'confirm',{id:room.id,version:saved.version})).closed)
})
