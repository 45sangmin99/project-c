import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash } from 'node:crypto'
import { seed } from './catalog.mjs'

export const token = () => randomBytes(32).toString('base64url')
export const digest = data => createHash('sha256').update(data).digest('hex')
const minute = 60000
const valid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
function requireThat(ok, status = 401) {
  if (!ok) throw Object.assign(Error('Rejected'), {status})
}

export function database(path) {
  const db = new DatabaseSync(path, {timeout:5000})
  db.exec('PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;' +
    'CREATE TABLE IF NOT EXISTS invites (hash TEXT PRIMARY KEY, expires INTEGER);' +
    'CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, owner TEXT, body TEXT, expires INTEGER);')
  return db
}

export function issue(db, now = Date.now()) {
  const code = token()
  db.prepare('INSERT INTO invites VALUES (?,?)').run(digest(code), now + 30 * minute)
  return code
}

// One process on the pilot host. Persistent submissions and volatile credentials are separate.
export class Rooms {
  constructor(provider, db, runtime, clock = Date.now) {
    this.provider = provider
    this.db = db
    this.clock = clock
    this.runtime = new DatabaseSync(runtime)
    this.runtime.exec('CREATE TABLE IF NOT EXISTS sessions (owner TEXT PRIMARY KEY, body TEXT)')
    this.sessions = new Map()
    this.operations = new Map()
    for (const {owner, body} of this.runtime.prepare('SELECT * FROM sessions').all()) {
      this.sessions.set(owner, JSON.parse(body))
    }
  }
  persist(session) {
    this.runtime.prepare('INSERT OR REPLACE INTO sessions VALUES (?,?)').run(session.owner, JSON.stringify(session))
    this.sessions.set(session.owner, session)
  }
  redeem(code) {
    requireThat(valid(code))
    const now = this.clock()
    requireThat(this.db.prepare('DELETE FROM invites WHERE hash=? AND expires>?').run(digest(code), now).changes)
    const key = token()
    this.persist({owner:digest(key), expires:now + 10 * 60 * minute})
    return {key}
  }
  authenticate(key) {
    requireThat(valid(key))
    const session = this.sessions.get(digest(key))
    requireThat(session && session.expires > this.clock())
    return session
  }
  // Serialize one owner's refreshes and submissions without blocking other users.
  async run(session, action, body = {}) {
    const {owner} = session
    const previous = this.operations.get(owner) ?? Promise.resolve()
    const operation = previous.catch(() => {}).then(() => this.handle(session, action, body))
    this.operations.set(owner, operation)
    try { return await operation } finally {
      if (operation === this.operations.get(owner)) this.operations.delete(owner)
    }
  }
  async handle(s, action, body) {
    const now = this.clock()
    const {problem, language = '', id} = body
    if (action === 'expire') return this.expire(s)
    requireThat(s.expires > now && this.sessions.has(s.owner))
    requireThat(!s.quarantined, 507)
    if (s.closed) {
      requireThat(action === 'confirm' && id === s.id && body.version === s.version, 410)
      return {closed:true}
    }
    if (action === 'start') {
      requireThat(typeof problem === 'string' && typeof language === 'string', 400)
      if (!s.id) {
        let spec
        try { spec = seed(problem, language) } catch { requireThat(false, 400) }
        const occupied = new Set([...this.sessions.values()].map(v => v.slot))
        const slot = this.provider.slots.find(i => !occupied.has(i))
        requireThat(slot !== undefined, 409)
        // Claim synchronously before the first await.
        Object.assign(s, {slot, problem, language, id:randomBytes(16).toString('hex')})
        this.persist(s)
        try {
          s.target = await this.provider.create(spec.files, slot, s.id)
          s.started = this.clock()
          s.deadline = s.started + Math.min(480, spec.minutes) * minute
          s.expires = s.deadline + 60 * minute
          this.touch(s)
        } catch (error) {
          if (s.target) {
            await this.provider.stop(s.target.cid)
            await this.provider.removeFiles(s.id)
          }
          for (const k of ['id','slot','target']) delete s[k]
          this.persist(s)
          throw error
        }
      }
      requireThat(s.problem === problem && (s.language === language || !language), 409)
    } else requireThat(id === s.id && s.id, 404)
    if (s.target && !this.active(s)) await this.expire(s)
    if (action === 'end' && s.target) {
      try { await this.save(s) } catch { requireThat(false, 422) }
      await this.release(s)
    }
    if (action === 'start' || action === 'status' || action === 'end') {
      requireThat(s.target || s.version, 410)
      return {id:s.id, started:s.started, deadline:s.deadline, idle:s.idle,
        online:!!s.target && this.active(s), language:s.language, problem:s.problem}
    }
    if (action === 'ticket') {
      requireThat(this.active(s), 410)
      this.touch(s)
      const ticket = token()
      s.ticket = {hash:digest(ticket), until:now + minute}
      return {ticket}
    }
    if (action === 'preview') {
      if (s.target) {
        requireThat(this.active(s), 410)
        this.touch(s)
        try { await this.save(s) } catch { requireThat(false, 422) }
      }
      const record = this.db.prepare('SELECT body FROM records WHERE id=? AND owner=?').get(s.id, s.owner)
      requireThat(record && digest(record.body) === s.version, 503)
      return {...JSON.parse(record.body), version:s.version}
    }
    if (action === 'confirm') {
      requireThat(s.version && body.version === s.version, 412)
      const row = this.db.prepare('SELECT body FROM records WHERE id=? AND owner=?').get(s.id, s.owner)
      requireThat(row && digest(row.body) === s.version, 503)
      if (s.target) {
        const current = await this.snapshot(s)
        requireThat(JSON.stringify(current) === JSON.stringify(JSON.parse(row.body).files), 412)
        await this.release(s)
      }
      s.closed = true
      this.persist(s)
      return {closed:true}
    }
    requireThat(false, 404)
  }
  touch(s) {
    s.idle = Math.min(s.deadline, this.clock() + 30 * minute)
    this.persist(s)
  }
  active(s) {
    return !!s.target && !s.closing && this.clock() < Math.min(s.idle, s.deadline, s.expires)
  }
  exchange(ticket) {
    requireThat(valid(ticket))
    const s = [...this.sessions.values()].find(v => v.ticket?.hash === digest(ticket))
    requireThat(s && this.active(s) && s.ticket.until > this.clock())
    delete s.ticket
    const cookie = token()
    s.browser = digest(cookie)
    this.touch(s)
    return {id:s.id, cookie}
  }
  access(id, cookie) {
    requireThat(valid(cookie))
    const s = [...this.sessions.values()].find(v => v.id === id)
    requireThat(s && this.active(s) && s.browser === digest(cookie))
    return s
  }
  snapshot(s) {
    return this.provider.snapshot(s.target.cid, seed(s.problem, s.language).files)
  }
  async save(s) {
    const files = await this.snapshot(s)
    const submittedAt = this.clock()
    const body = JSON.stringify({problem:s.problem, files, submittedAt,
      usedSeconds:Math.floor((Math.min(s.deadline, submittedAt) - s.started) / 1000)})
    this.db.prepare('INSERT OR REPLACE INTO records VALUES (?,?,?,?)')
      .run(s.id, s.owner, body, submittedAt + 24 * 60 * minute)
    s.version = digest(body)
    this.persist(s)
  }
  async release(s, preserve = false) {
    s.closing = true
    delete s.browser
    delete s.ticket
    this.persist(s)
    this.disconnect?.(s.id)
    await this.provider.stop(s.target.cid)
    if (preserve) s.quarantined = true
    else await this.provider.removeFiles(s.id)
    delete s.target
    delete s.slot
    this.persist(s)
  }
  async expire(s) {
    if (s.target && !this.active(s)) {
      this.disconnect?.(s.id)
      if (!s.closing) {
        try { await this.save(s) }
        catch {
          // Remove the IDE and its tmpfs home even when the archive is invalid or the store is full.
          s.quarantined = true
          console.error('Workspace retained for administrator recovery:', s.id)
        }
      }
      await this.release(s, s.quarantined === true)
    }
    if (this.clock() >= s.expires && !s.target) {
      this.sessions.delete(s.owner)
      this.runtime.prepare('DELETE FROM sessions WHERE owner=?').run(s.owner)
    }
  }
  async reconcile() {
    const live = new Set(await this.provider.list())
    for (const s of this.sessions.values()) {
      if (s.target && live.delete(s.target.cid)) continue
      if (s.id && !s.closed && (s.target || s.slot !== undefined)) {
        // Crash or OOM. Never route a stale session to a later occupant of the same port.
        delete s.target
        delete s.slot
        s.quarantined = true
        this.persist(s)
      }
    }
    // Only this service's labeled orphan processes, never any other user's files.
    for (const cid of live) await this.provider.stop(cid)
  }
  async sweep() {
    for (const s of this.sessions.values()) {
      if (!this.operations.has(s.owner)) await this.run(s, 'expire').catch(() => {})
    }
    this.db.prepare('DELETE FROM invites WHERE expires<=?').run(this.clock())
    this.db.prepare('DELETE FROM records WHERE expires<=?').run(this.clock())
  }
}
