import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { validateSnapshot } from './catalog.mjs'

const load = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const image = 'aiboj-workspace:team'
const label = 'sphinx.managed=web'
const volumeName = id => {
  if (!/^[a-f0-9]{32}$/.test(id)) throw Error('Invalid volume')
  return 'sphinx-work-' + id
}


function docker(args, input, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = execFile('docker', args, {env,timeout: 60000, maxBuffer: 2105344}, (err, stdout, stderr) => {
      if (err && process.env.SPHINX_DOCKER_TEST === 'yes' && args[0] === 'run') {
        console.error(stderr.replaceAll(env.PASSWORD, '[redacted]').slice(0, 500))
      }
      if (err) reject(Error('Docker ' + args[0] + ' failed'))
      else resolve(stdout.trim())
    })
    child.stdin.on('error', reject)
    child.stdin.end(input)
  })
}

async function login(password, upstream) {
  for (let i = 0; i < 60; i++) {
    const ok = await fetch(upstream + '/healthz', {signal: AbortSignal.timeout(1000)})
      .then(r => r.ok, () => false)
    if (ok) {
      const res = await fetch(upstream + '/login', {
        method: 'POST', redirect: 'manual', body: new URLSearchParams({password}),
        signal: AbortSignal.timeout(10000), headers: {origin: upstream},
      })
      const cookie = res.headers.getSetCookie()[0]?.split(';')[0]
      if (cookie && res.status >= 300 && res.status < 400) return cookie
      throw Error('IDE login failed')
    }
    await wait(500)
  }
  throw Error('IDE timeout')
}

export const provider = {
  slots: Object.freeze([0, 1, 2]),
  async list() {
    const result = await docker(['ps', '--no-trunc', '--filter', 'label=' + label, '--format', '{{.ID}}'])
    return result.split('\n').filter(cid => /^[a-f0-9]{64}$/.test(cid))
  },
  async create(files, slot, id) {
    if (!this.slots.includes(slot)) throw Error('Invalid slot')
    const port = 18443 + slot
    const upstream = 'http://127.0.0.1:' + port
    const password = randomBytes(32).toString('base64url')
    const volume = volumeName(id)
    await docker(['volume','create','--label',label,volume])
    let cid
    try {
      cid = await docker(['run','-d','--pull=never','--init','--rm','--name','sphinx-workspace-' + slot,
      '--label',label,'--env','PASSWORD','--log-driver=none',
      '--cgroup-parent=sphinx.slice','--cpus=2','--cpu-shares=1024','--memory=4g','--memory-swap=4g','--pids-limit=256','--user','1000:1000',
      '--cap-drop=ALL','--security-opt=no-new-privileges','--read-only',
      '--mount','type=volume,src=' + volume + ',dst=/workspace,volume-nocopy',
      '--tmpfs','/tmp:rw,exec,nosuid,nodev,mode=1777,size=512m',
      '--tmpfs','/home/node:rw,nosuid,nodev,uid=1000,gid=1000,mode=0700,size=256m',
      '-e','HOME=/home/node','-e','npm_config_cache=/tmp/npm-cache',
      '-p','127.0.0.1:' + port + ':8080','-w','/workspace',image,
      '/usr/lib/code-server/bin/code-server','--auth','password','--bind-addr','0.0.0.0:8080',
      '--disable-telemetry','--disable-update-check','--disable-proxy','--disable-getting-started-override',
      '/workspace'], undefined, {...process.env, PASSWORD:password})
    if (!/^[a-f0-9]{64}$/.test(cid)) throw Error('Invalid container ID')
      for (const readOnly of [true, false]) {
        const subset = files.filter(f => f.readOnly === readOnly)
        await docker(['exec','-i','--user',readOnly ? '0:0' : '1000:1000',cid,
          '/usr/local/bin/node','-e',load('./seed.cjs')],JSON.stringify(subset))
      }
      return {cid, port, cookie: await login(password, upstream)}
    } catch (error) {
      if (cid && /^[a-f0-9]{64}$/.test(cid)) await this.stop(cid)
      await this.removeFiles(id)
      throw error
    }
  },
  async snapshot(cid, files) {
    const ignored = files.filter(f => f.readOnly).map(f => f.name)
    const output = await docker(['exec','-i',cid,'/usr/local/bin/node','-e',load('./collect.cjs')], JSON.stringify(ignored))
    return validateSnapshot(JSON.parse(output), files)
  },
  async removeFiles(id) {
    const name = volumeName(id)
    const volumes = await docker(['volume','ls','--filter','label=' + label,'--format','{{.Name}}'])
    if (volumes.split('\n').includes(name)) await docker(['volume','rm',name])
  },
  async stop(cid) {
    if ((await this.list()).includes(cid)) await docker(['rm','-f',cid])
    if ((await this.list()).includes(cid)) throw Error('Container cleanup pending')
  },
}
