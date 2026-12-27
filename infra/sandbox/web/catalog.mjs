import { readFileSync } from 'node:fs'
import { problemFiles, tasks } from '../team/problems.mjs'

const read = file => JSON.parse(readFileSync(new URL('../../../apps/web/public/problems/' + file, import.meta.url), 'utf8'))
export const catalog = read('index.json')
const minutes = [60, 90, 90, 60, 120, 60, 90, 90, 120, 60]
const protectedName = /^(credentials?(\..*)?|secrets?(\..*)?|auth\.json|id_(rsa|ed25519|ecdsa).*|.*\.(pem|key|p12|pfx|jks|keystore|kdbx))$/i

export function checkPath(name, template = false) {
  if (template && name === '.env.example') return
  if (typeof name !== 'string' || name.length > 300 ||
    name.split('/').some(part => !part || part.startsWith('.') ||
      /[\\:\x00-\x1f\x7f]/.test(part) || protectedName.test(part))) throw Error('Unsafe path')
}

export function validateSnapshot(files, sources) {
  if (!Array.isArray(files) || files.length > 300 || Buffer.byteLength(JSON.stringify(files)) > 2097152)
    throw Error('Submission limit')
  const used = new Set(sources.filter(f => f.readOnly).map(f => f.name))
  return files.map(({ name, text }) => {
    checkPath(name)
    if (used.has(name) || typeof text !== 'string' || text.includes('\0') ||
      /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}\b|sk-(?:proj-)?[a-zA-Z0-9_-]{32,}|"(?:access_token|refresh_token|OPENAI_API_KEY)"\s*:\s*"[^"]{8}/.test(text))
      throw Error('Unsafe submission')
    used.add(name)
    return { name, text }
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

export function seed(id, language) {
  const entries = new Map()
  const add = (name, text, readOnly = true) => {
    checkPath(name, true)
    if (entries.has(name) || typeof text !== 'string') throw Error('Catalog conflict')
    entries.set(name, { name, text, readOnly })
  }
  const index = tasks.findIndex(([number]) => id === number)
  if (index >= 0 && !language) {
    const data = problemFiles(id)
    const statement = data['README.md'].replace('답안 복사로 Playground에 옮기세요.', 'Sphinx에서 제출하세요.')
    add('README.md', statement)
    add('문제 설명.md', statement)
    add('평가 기준.md', '# 평가 기준\n\n설계 · 결과물 · 리소스 활용 · 이해도 · 검증 · 소통 (각 100점)')
    for (const [name, text] of Object.entries(data)) {
      if (name !== 'README.md') add(name, text, name.startsWith('data/'))
    }
    return { files: [...entries.values()], minutes: minutes[index] }
  }
  if (!/^[a-z][a-z0-9-]*$/.test(id) || !catalog.includes(id)) throw Error('Unknown task')
  const task = read(id + '/manifest.json')
  const selected = language ? task.languages?.find(o => o.name === language) : task.languages?.[0]
  if (language && !selected) throw Error('Unknown language')
  const description = ['# ' + task.title, task.client + ' · ' + task.request,
    ...task.sections.map(s => ['## ' + s.title, ...s.items.map(i => '- ' + i)].join('\n')),
    task.sourceUrl].filter(Boolean).join('\n\n')
  const targets = (task.deliverables ?? []).map(rule =>
    '- ' + rule.label + ' — ' + rule.paths.join(' / ') + (rule.exclude?.length ? ' (제외 ' + rule.exclude.join(', ') + ')' : ''))
  add('문제 설명.md', description)
  add('평가 기준.md', ['# 제출 전 확인', ...task.criteria.map(i => '- ' + i), ...targets].join('\n\n'))
  if (task.files === 'files.json') {
    for (const file of read(id + '/files.json')) add(file.path, file.text, !file.editable)
  }
  for (const name of [...task.starters, ...(selected?.files ?? [])]) {
    if (!entries.has(name)) add(name, '', false)
  }
  if (!entries.has('README.md')) add('README.md', description)
  if (!Number.isSafeInteger(task.timeLimitMinutes) || task.timeLimitMinutes <= 0) throw Error('Invalid duration')
  return { files: [...entries.values()], minutes: task.timeLimitMinutes }
}
