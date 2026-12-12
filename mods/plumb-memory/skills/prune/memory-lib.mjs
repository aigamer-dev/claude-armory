import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const INDEX = 'MEMORY.md'

/** The auto-memory folder Claude Code uses for a project folder. */
export function memoryDirFor(project, home = os.homedir()) {
  return path.join(home, '.claude', 'projects', path.resolve(project).replace(/[^A-Za-z0-9]/g, '-'), 'memory')
}

/** Split a memory file into frontmatter fields and body. */
export function parseEntry(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text)
  if (!m) return { meta: {}, body: text }
  const meta = {}
  let inMeta = false
  for (const line of m[1].split('\n')) {
    const kv = /^(\w+):\s*(.*)$/.exec(line)
    if (kv && !line.startsWith(' ')) {
      inMeta = kv[1] === 'metadata'
      meta[kv[1]] = kv[2].trim()
    } else if (inMeta) {
      const sub = /^\s+(\w+):\s*(.*)$/.exec(line)
      if (sub) meta[sub[1]] = sub[2].trim()
    }
  }
  return { meta, body: m[2] }
}

/** Paths and identifiers an entry names in backticks. Paths have a slash or an extension. */
export function claimsOf(body) {
  const paths = new Set()
  const idents = new Set()
  for (const m of body.matchAll(/`([^`\n]{2,120})`/g)) {
    const c = m[1].trim()
    if (/[\s*<>{}$|=]/.test(c) || /^[a-z][a-z0-9+.-]*:\/\//i.test(c)) continue
    if (c.startsWith('~') || /^\/(home|Users|tmp|etc|usr|var)\b/.test(c)) continue
    if (c.includes('/') || /\.[A-Za-z0-9]{1,6}$/.test(c)) paths.add(c.replace(/:\d+(-\d+)?$/, ''))
    else if (/^[A-Za-z_][A-Za-z0-9_]{3,}(\(\))?$/.test(c) && /[A-Z_]|\(\)/.test(c)) idents.add(c.replace(/\(\)$/, ''))
  }
  return { paths: [...paths], idents: [...idents] }
}

/** Does `ident` appear in the project's files? Uses git grep, else a bounded walk. */
export function identExists(project, ident) {
  try {
    execFileSync('git', ['-C', project, 'grep', '-qF', '--', ident], { stdio: 'ignore' })
    return true
  } catch (e) {
    if (e && e.status === 1) return false
  }
  let seen = 0
  const walk = (dir) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return false
    }
    for (const en of entries) {
      if (en.name === 'node_modules' || en.name === '.git' || en.isSymbolicLink()) continue
      const f = path.join(dir, en.name)
      if (en.isDirectory()) {
        if (walk(f)) return true
      } else if (++seen < 3000) {
        try {
          if (fs.statSync(f).size < 500_000 && fs.readFileSync(f, 'utf8').includes(ident)) return true
        } catch {
          // unreadable
        }
      }
    }
    return false
  }
  return walk(project)
}

/** Check every entry in a memory folder. `has(project, ident)` is injected for tests. */
export function audit(memDir, project, { has = identExists, now = Date.now() } = {}) {
  let files = []
  try {
    files = fs.readdirSync(memDir).filter((f) => f.endsWith('.md') && f !== INDEX)
  } catch {
    return { memDir, error: 'memory folder not found', entries: [], orphans: [], danglingIndex: [] }
  }
  let index = ''
  try {
    index = fs.readFileSync(path.join(memDir, INDEX), 'utf8')
  } catch {
    // no index
  }
  const entries = []
  for (const f of files) {
    const text = fs.readFileSync(path.join(memDir, f), 'utf8')
    const { meta, body } = parseEntry(text)
    const { paths, idents } = claimsOf(body)
    const deadPaths = paths.filter((p) => !fs.existsSync(path.resolve(project, p)))
    const deadIdents = idents.filter((i) => !has(project, i))
    const type = meta.type || ''
    const checked = type !== 'user' && type !== 'feedback' && paths.length + idents.length > 0
    entries.push({
      file: f,
      name: meta.name || f.replace(/\.md$/, ''),
      type,
      ageDays: Math.floor((now - fs.statSync(path.join(memDir, f)).mtimeMs) / 86_400_000),
      claims: paths.length + idents.length,
      deadPaths: checked ? deadPaths : [],
      deadIdents: checked ? deadIdents : [],
      indexed: index.includes(`(${f})`),
      score: checked ? deadPaths.length * 2 + deadIdents.length : 0,
    })
  }
  const orphans = entries.filter((e) => !e.indexed).map((e) => e.file)
  const danglingIndex = [...index.matchAll(/\]\(([^)\s]+\.md)\)/g)].map((m) => m[1]).filter((f) => !files.includes(f))
  entries.sort((a, b) => b.score - a.score)
  return { memDir, entries, orphans, danglingIndex }
}

/** Plan archiving entries by file name. Refuses names that are not plain files in the folder. */
export function plan(memDir, names, { date = new Date().toISOString().slice(0, 10) } = {}) {
  const moves = []
  const refused = []
  for (const n of names) {
    const f = path.basename(n)
    if (f !== n || !f.endsWith('.md') || f === INDEX) refused.push({ file: n, why: 'not a memory entry file name' })
    else if (!fs.existsSync(path.join(memDir, f))) refused.push({ file: n, why: 'does not exist' })
    else moves.push({ file: f, from: path.join(memDir, f), to: path.join(memDir, '_archive', date, f) })
  }
  let backup = path.join(path.dirname(memDir), `memory-backup-${date}`)
  for (let n = 2; fs.existsSync(backup); n++) backup = path.join(path.dirname(memDir), `memory-backup-${date}-${n}`)
  return { moves, refused, backup }
}

/** Back up the folder, move the files, drop their lines from the index (kept in the manifest). */
export function apply(memDir, p, { reason = '', date = new Date().toISOString().slice(0, 10) } = {}) {
  if (fs.existsSync(p.backup)) throw new Error(`backup folder exists already: ${p.backup}`)
  fs.cpSync(memDir, p.backup, { recursive: true })
  const indexFile = path.join(memDir, INDEX)
  let lines = []
  try {
    lines = fs.readFileSync(indexFile, 'utf8').split('\n')
  } catch {
    // no index
  }
  const removed = []
  for (const m of p.moves) {
    fs.mkdirSync(path.dirname(m.to), { recursive: true })
    fs.renameSync(m.from, m.to)
    const hit = lines.filter((l) => l.includes(`(${m.file})`))
    removed.push(...hit)
    lines = lines.filter((l) => !l.includes(`(${m.file})`))
  }
  if (lines.length) fs.writeFileSync(indexFile, lines.join('\n'))
  const dir = path.join(memDir, '_archive', date)
  fs.appendFileSync(
    path.join(dir, 'MANIFEST.md'),
    `# Archived ${date}\n\n${reason ? `Reason: ${reason}\n\n` : ''}Backup of the whole folder before this change: ${p.backup}\n\n${p.moves.map((m) => `- ${m.file}`).join('\n')}\n\nIndex lines removed:\n\n${removed.join('\n') || '(none)'}\n\nTo restore, move a file back to ${memDir} and add its index line again.\n`,
  )
  return { moved: p.moves.length, backup: p.backup, removedIndexLines: removed.length }
}
