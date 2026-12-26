import { readFileSync } from 'node:fs'
import { isIPv4 } from 'node:net'
import { provider } from './files.mjs'
import { database, Rooms } from './rooms.mjs'
import { gateway } from './gateway.mjs'

process.umask(0o077)
const ip = process.env.SANDBOX_IP
if (!isIPv4(ip) || ip === '3.36.26.80') throw Error('Missing sandbox address')
const rooms = new Rooms(provider, database('/var/lib/sphinx/records.db'), '/run/sphinx/sessions.db')
const server = gateway({rooms, site:'https://sphinxjudge.duckdns.org', origin:'https://' + ip,
  cert:readFileSync(process.env.CREDENTIALS_DIRECTORY + '/cert'),
  key:readFileSync(process.env.CREDENTIALS_DIRECTORY + '/key')})
await rooms.reconcile()
await rooms.sweep()
setInterval(() => rooms.sweep().catch(() => console.error('Workspace recovery pending')), 10000)
server.listen(443, ip === '127.0.0.1' ? ip : '0.0.0.0')
