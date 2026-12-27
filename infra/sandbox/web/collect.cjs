// Only read text under pinned directory descriptors. Never follow a renamed parent.
const fs = require('node:fs')
const {isUtf8} = require('node:buffer')
const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK, O_DIRECTORY } = fs.constants
const protectedPaths = new Set(JSON.parse(fs.readFileSync(0, 'utf8')))
const skip = new Set(['node_modules','dist','coverage','build','__pycache__','target','vendor','venv'])
const files = []
let bytes = 0, count = 0
function walk(path, prefix, depth) {
  if (depth > 18) throw Error('Depth')
  const dir = fs.openSync(path, O_RDONLY | O_NOFOLLOW | O_DIRECTORY)
  try {
    const pinned = '/proc/self/fd/' + dir
    for (const entry of fs.readdirSync(pinned, { withFileTypes:true })) {
      if (++count > 5000) throw Error('Count')
      const name = prefix + entry.name
      if (protectedPaths.has(name) || entry.name.startsWith('.') || skip.has(entry.name) ||
          /^(credentials?(\..*)?|secrets?(\..*)?|auth\.json|id_(rsa|ed25519|ecdsa).*|.*\.(pem|key|p12|pfx|jks|keystore|kdbx))$/i.test(entry.name)) continue
      const leaf = pinned + '/' + entry.name
      if (entry.isDirectory()) { walk(leaf, name + '/', depth + 1); continue }
      if (!entry.isFile()) continue
      const fd = fs.openSync(leaf, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
      try {
        const file = fs.fstatSync(fd)
        if (!file.isFile() || file.nlink !== 1 || file.uid !== 1000) continue
        bytes += file.size
        if (bytes > 2097152 || files.length >= 300) throw Error('Size')
        const buf = Buffer.alloc(file.size)
        if (fs.readSync(fd, buf, 0, buf.length, 0) !== file.size || fs.fstatSync(fd).mtimeMs !== file.mtimeMs) throw Error('Retry')
        if (buf.includes(0) || !isUtf8(buf)) throw Error('Only UTF-8 text supported')
        files.push({ name, text:buf.toString() })
      } finally { fs.closeSync(fd) }
    }
  } finally { fs.closeSync(dir) }
}
walk('/workspace', '', 0)
process.stdout.write(JSON.stringify(files))
