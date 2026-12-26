// Before the proxy opens, create protected files and sticky parent directories
// as root, then create editable starters as the unprivileged workspace user.
const fs = require('node:fs')
const path = require('node:path')
const root = process.getuid() === 0
if (process.cwd() !== '/workspace' || (!root && process.getuid() !== 1000)) process.exit(1)
process.umask(0o022)
if (root) fs.chmodSync('/workspace', 0o1777)
for (const {name,text,readOnly} of JSON.parse(fs.readFileSync(0, 'utf8'))) {
  if (readOnly !== root || !path.resolve(name).startsWith('/workspace/')) process.exit(1)
  const dir = path.dirname(name)
  fs.mkdirSync(dir, { recursive: true })
  if (root) {
    for (let folder = dir; folder !== '.'; folder = path.dirname(folder)) fs.chmodSync(folder, 0o1777)
  }
  fs.writeFileSync(name, text, { flag: 'wx', mode: root ? 0o444 : 0o644 })
}
