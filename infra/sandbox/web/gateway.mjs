import { request } from 'node:http'
import { createServer } from 'node:https'

function check(condition, status = 403) {
  if (!condition) throw Object.assign(Error('Invalid request'), {status})
}
function send(res, status, result = {}) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(result))
}
async function input(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    check(body.length < 4096, 413)
  }
  return body
}

// The shell and its iframe share the dedicated IDE origin. Never frame Sphinx itself.
function desktop(id) {
  return '<!doctype html><html lang="ko"><meta charset="utf-8"><title>Sphinx · VS Code</title>' +
    '<style>body{margin:0}iframe{display:block;width:100%;height:100dvh;border:0}</style>' +
    '<iframe title="VS Code" src="/w/' + id + '/?folder=/workspace" allow="clipboard-read; clipboard-write"></iframe>' +
    '<script>const frame=document.querySelector("iframe");let last=0;' +
    'function touch(event){if(!event.isTrusted||Date.now()-last<30000)return;last=Date.now();' +
    'fetch("/active/' + id + '",{method:"POST"}).catch(()=>{})}' +
    'frame.onload=()=>{for(const event of ["keydown","pointerdown","wheel"])' +
    'frame.contentWindow.addEventListener(event,touch,true)}</script></html>'
}

export function gateway({rooms, site, origin, cert, key}) {
  const host = new URL(origin).host
  const sockets = new Map()
  const requests = new Map()
  const server = createServer({cert, key, minVersion:'TLSv1.2', requestTimeout:15000, headersTimeout:10000})
  rooms.disconnect = id => {
    for (const socket of sockets.get(id) ?? []) socket.destroy()
    sockets.delete(id)
  }
  function authorize(req) {
    const match = /^\/(desk|w|active)\/([a-f0-9]{32})(\/.*)?$/.exec(req.url)
    check(req.headers.host === host && match, 401)
    check(!req.headers.origin || req.headers.origin === origin)
    const cookie = req.headers.cookie?.match(/(?:^|; *)__Host-sphinx=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
    return {session:rooms.access(match[2], cookie), route:match[1], path:match[3]}
  }
  function forward(req, res, head) {
    const {session:s, route, path} = authorize(req)
    if (!head && !path && route === 'desk' && req.method === 'GET') {
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','X-Frame-Options':'DENY',
        'Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'"})
      return res.end(desktop(s.id))
    }
    if (!head && !path && route === 'active' && req.method === 'POST' && req.headers.origin === origin) {
      rooms.touch(s)
      return send(res, 200)
    }
    check(route === 'w' && path?.startsWith('/') && !path.startsWith('//'))
    check(req.headers['sec-fetch-dest'] !== 'serviceworker' && !req.headers['service-worker'])
    if (head) check(req.headers.origin === origin && req.headers.upgrade?.toLowerCase() === 'websocket')
    const headers = {host, cookie:s.target.cookie, 'x-forwarded-proto':'https'}
    for (const name of ['accept','accept-language','accept-encoding','content-type','content-length','range',
      'origin','user-agent','sec-websocket-key','sec-websocket-version','sec-websocket-protocol','sec-websocket-extensions']) {
      if (req.headers[name] !== undefined) headers[name] = req.headers[name]
    }
    if (head) Object.assign(headers, {connection:'Upgrade', upgrade:'websocket'})
    const proxy = request({hostname:'127.0.0.1', port:s.target.port, path, method:req.method, headers, agent:false})
    if (!sockets.has(s.id)) sockets.set(s.id, new Set())
    const group = sockets.get(s.id)
    function track(item) {
      group.add(item)
      item.on('close', () => group.delete(item))
      item.on('error', () => res.destroy())
    }
    track(proxy)
    res.on('close', () => proxy.destroy())
    proxy.on('response', upstream => {
      if (head || !rooms.active(s)) { upstream.destroy(); res.destroy(); return }
      const out = {...upstream.headers}
      for (const name of Object.keys(out)) {
        if (/^(set-cookie|clear-site-data|service-worker-allowed|connection|access-control-|strict-transport-security)/.test(name))
          delete out[name]
      }
      if (out.location?.startsWith('/')) out.location = '/w/' + s.id + out.location
      out['cache-control'] = 'private, no-store'
      out['x-frame-options'] = 'SAMEORIGIN'
      res.writeHead(upstream.statusCode, out)
      upstream.on('error', () => res.destroy()).pipe(res)
    })
    if (head) {
      proxy.on('upgrade', (up, peer, extra) => {
        if (!rooms.active(s) || !up.headers['sec-websocket-accept']) {peer.destroy(); res.destroy(); return}
        track(peer)
        track(res)
        let response = 'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n'
        for (const name of ['sec-websocket-accept','sec-websocket-protocol','sec-websocket-extensions']) {
          if (up.headers[name]) response += name + ': ' + up.headers[name] + '\r\n'
        }
        res.write(response + '\r\n')
        if (extra.length) res.write(extra)
        if (head.length) peer.write(head)
        peer.on('close', () => res.destroy())
        res.on('close', () => peer.destroy())
        res.pipe(peer).pipe(res)
      })
      proxy.end()
    } else req.pipe(proxy)
  }
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    try { forward(req, socket, head) } catch { socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n') }
  })
  server.on('request', async (req, res) => {
    try {
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('X-Content-Type-Options','nosniff')
      check(req.headers.host === host)
      if (!req.url.startsWith('/session/') && req.url !== '/open') return forward(req, res)
      check(req.headers.origin === site)
      res.setHeader('Access-Control-Allow-Origin', site)
      res.setHeader('Vary','Origin')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
      if (req.method === 'OPTIONS') return send(res, 204)
      check(req.method === 'POST', 405)
      const ip = req.socket.remoteAddress
      const minute = Math.floor(Date.now()/60000)
      if (requests.get(ip)?.minute !== minute) requests.set(ip,{minute,count:0})
      check(++requests.get(ip).count <= 180, 429)
      if (requests.size > 5000) requests.delete(requests.keys().next().value)
      if (req.url === '/open') {
        check(req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))
        const {id, cookie} = rooms.exchange(new URLSearchParams(await input(req)).get('ticket'))
        res.writeHead(303, {Location:'/desk/' + id, 'Clear-Site-Data':'"cache", "storage"',
          'Set-Cookie':'__Host-sphinx=' + cookie + '; Path=/; Secure; HttpOnly; SameSite=Lax'})
        return res.end()
      }
      check(req.headers['content-type'] === 'application/json', 415)
      const action = req.url.slice('/session/'.length)
      check(['redeem','start','status','ticket','preview','confirm','end'].includes(action), 404)
      const body = JSON.parse(await input(req))
      check(body && typeof body === 'object' && !Array.isArray(body), 400)
      if (action === 'redeem') return send(res, 200, rooms.redeem(body.code))
      const session = rooms.authenticate(req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1])
      send(res, 200, await rooms.run(session, action, body))
    } catch (err) {
      if (!res.headersSent) send(res, err.status ?? (err instanceof SyntaxError ? 400 : 503))
      else res.destroy()
    }
  })
  return server
}
