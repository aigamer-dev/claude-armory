import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

export const SKIP_DIRS = new Set(['node_modules', '.git', '_archive', '.archive', 'dist', 'build', '.next', 'vendor', '.venv', '__pycache__', '.claude'])
export const DOC_EXT = /\.(md|mdx|markdown|txt)$/i
const KEEP_NAMES = /^(README|CHANGELOG|LICENSE|CONTRIBUTING|SECURITY|CODE_OF_CONDUCT|AGENTS|CLAUDE)(\.[^.]+)?$/i
export const STALE_STATUS = /^---\s*\n(?:[^\n]*\n){0,30}?\s*status:\s*["']?(stale|archived|superseded|obsolete)\b/i

/** Documents under root, skipping build output, archives and the usual project files. */
export function findDocs(root, { limit = 2000 } = {}) {
  const out = []
  const walk = (dir) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (out.length >= limit) return
      const full = path.join(dir, e.name)
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(full)
      } else if (e.isFile() && DOC_EXT.test(e.name) && !KEEP_NAMES.test(e.name)) {
        out.push(full)
      }
    }
  }
  walk(root)
  return out
}

/** Relative paths a document points at: markdown links and backticked paths with an extension or slash. */
export function refsOf(text) {
  const refs = new Set()
  const add = (r) => {
    const c = r.split('#')[0].split('?')[0].trim()
    if (!c || /^[a-z][a-z0-9+.-]*:/i.test(c) || c.startsWith('/') || c.startsWith('~') || /[\s*<>{}$|]/.test(c)) return
    if (/\.[A-Za-z0-9]{1,6}$/.test(c) || c.endsWith('/')) refs.add(c)
  }
  for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) add(m[1])
  for (const m of text.matchAll(/`([^`\n]+)`/g)) if (m[1].includes('/') || /\.[A-Za-z0-9]{1,6}$/.test(m[1])) add(m[1])
  return [...refs]
}

export function statusOf(text) {
  const m = STALE_STATUS.exec(text.slice(0, 800))
  return m ? m[1].toLowerCase() : undefined
}

/** Ticket-style TODO/FIXME mentions in a document. */
export function todosOf(text) {
  return [...text.matchAll(/\b(TODO|FIXME)\s*\(([^)\n]{1,60})\)/g)].map((m) => `${m[1]}(${m[2]})`)
}

export function gitDate(root, file) {
  try {
    const out = execFileSync('git', ['-C', root, 'log', '-1', '--format=%ct', '--', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return out ? Number(out) * 1000 : undefined
  } catch {
    return undefined
  }
}

/** Score and describe one document. `dateOf(rel)` is injected for tests. */
export function inspect(root, file, { now = Date.now(), dateOf = (rel) => gitDate(root, rel), staleDays = 60 } = {}) {
  const rel = path.relative(root, file)
  let text = ''
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    return undefined
  }
  const dir = path.dirname(file)
  const refs = refsOf(text)
  const dead = refs.filter((r) => !fs.existsSync(path.resolve(dir, r)) && !fs.existsSync(path.resolve(root, r)))
  const docDate = dateOf(rel) ?? fs.statSync(file).mtimeMs
  const newer = refs
    .filter((r) => !dead.includes(r))
    .filter((r) => {
      const resolved = fs.existsSync(path.resolve(dir, r)) ? path.resolve(dir, r) : path.resolve(root, r)
      const d = dateOf(path.relative(root, resolved))
      return d !== undefined && d > docDate
    })
  const status = statusOf(text)
  const ageDays = Math.floor((now - docDate) / 86_400_000)
  const todos = todosOf(text)
  const score = (status ? 5 : 0) + dead.length * 2 + newer.length + (ageDays > staleDays ? 1 : 0) + todos.length
  return { file: rel, lastChange: new Date(docDate).toISOString().slice(0, 10), ageDays, status, deadRefs: dead, changedAfter: newer, todos, score }
}

export function scan(root, opts = {}) {
  const docs = findDocs(root, opts)
  const items = docs.map((f) => inspect(root, f, opts)).filter(Boolean)
  const flagged = items.filter((i) => i.score > 0).sort((a, b) => b.score - a.score)
  return { root, scanned: items.length, flagged }
}
