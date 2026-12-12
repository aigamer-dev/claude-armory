import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** Folder names that mark an archive, besides the archive.json index. */
export const ARCHIVE_NAMES = ['_archive', '.archive']
export const STALE_STATUS = /^---\s*\n(?:[^\n]*\n){0,30}?\s*status:\s*["']?(stale|archived|superseded|obsolete)\b/i
const PATH_TOOLS = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'NotebookRead', 'Grep', 'Glob'])
/** Shell programs that do not read file contents, so naming an archive path is fine. */
const METADATA_ONLY = new Set(['ls', 'mkdir', 'stat', 'test', '[', 'pwd', 'basename', 'dirname', 'realpath'])
/** Shell programs that search a directory tree. */
const RECURSIVE = new Set(['grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'find', 'fd', 'fdfind', 'tree'])

const expand = (p, cwd) => path.resolve(cwd || '.', p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p)

/** Is `abs` inside an archive folder, or listed in the index? */
export function archivedPath(abs, items = []) {
  const parts = abs.split(path.sep)
  if (parts.some((s) => ARCHIVE_NAMES.includes(s))) return true
  return items.some((i) => {
    const a = path.resolve(i.path)
    return abs === a || abs.startsWith(a + path.sep)
  })
}

/** Frontmatter status check on the first bytes of a text file. */
export function taggedStale(abs) {
  try {
    if (!/\.(md|mdx|markdown|txt)$/i.test(abs)) return false
    const fd = fs.openSync(abs, 'r')
    try {
      const buf = Buffer.alloc(800)
      const n = fs.readSync(fd, buf, 0, 800, 0)
      return STALE_STATUS.test(buf.toString('utf8', 0, n))
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return false
  }
}

function defaultIsDir(p) {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

/** Split a command line into words, honouring quotes. No expansion, no substitution. */
export function words(segment) {
  const out = []
  const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g
  let m
  while ((m = re.exec(segment))) out.push(m[1] ?? m[2] ?? m[3])
  return out
}

/** Split on ; && || | and newlines (quotes are not tracked: a split inside quotes only adds a check). */
export function segments(command) {
  return command.split(/&&|\|\||[;|\n]/).map((s) => s.trim()).filter(Boolean)
}

const looksLikePath = (w) => /[\\/]/.test(w) || w.startsWith('~') || w.startsWith('.') || ARCHIVE_NAMES.includes(w)

function checkBash(command, cwd, items, exists, isDir) {
  for (const seg of segments(command)) {
    const ws = words(seg)
    // skip leading VAR=value words and sudo/env
    let i = 0
    while (i < ws.length && (/^[A-Za-z_]\w*=/.test(ws[i]) || ['sudo', 'env', 'command', 'time'].includes(ws[i]))) i++
    const prog = path.basename(ws[i] || '')
    const args = ws.slice(i + 1)
    const targets = args.filter((a) => !a.startsWith('-') && looksLikePath(a)).map((a) => expand(a, cwd))
    const hit = targets.find((t) => archivedPath(t, items))
    if (hit && !METADATA_ONLY.has(prog)) {
      // moving something into an archive is how files get archived
      const last = targets[targets.length - 1]
      const moveIn = prog === 'mv' && archivedPath(last, items) && targets.slice(0, -1).every((t) => !archivedPath(t, items))
      if (!moveIn) return { path: hit, why: `\`${prog}\` would touch ${hit}, which is archived` }
    }
    // a recursive search from a folder that holds an archive reads it too
    if (RECURSIVE.has(prog) && !hit) {
      const dirs = args.filter((a) => !a.startsWith('-')).map((a) => expand(a, cwd)).filter(isDir)
      const roots = dirs.length ? dirs : [path.resolve(cwd || '.')]
      for (const r of roots) {
        const inside = items.find((it) => path.resolve(it.path).startsWith(r + path.sep))
        const byName = ARCHIVE_NAMES.map((n) => path.join(r, n)).find((p) => exists(p))
        const arc = inside ? path.resolve(inside.path) : byName
        if (arc && !seg.includes(path.basename(arc))) {
          return { path: arc, why: `\`${prog}\` searches ${r}, which holds the archive ${arc}; exclude it by name (for example --exclude-dir=${path.basename(arc)} or --glob '!${path.basename(arc)}')` }
        }
      }
    }
  }
  return null
}

/**
 * Decide one tool call. Returns { decision: 'allow' | 'deny' | 'ask', reason? }.
 * `agentType` of a plumb-sweep agent is exempt: its job is to read stale files.
 */
export function decide({ tool, input, cwd, agentType, items = [], mode = 'deny', stale = taggedStale, exists = fs.existsSync, isDir = defaultIsDir }) {
  if (typeof agentType === 'string' && /^plumb-sweep(:|$)/.test(agentType)) return { decision: 'allow' }
  if (!input || typeof input !== 'object') return { decision: 'allow' }
  const verdict = (why) => ({
    decision: mode === 'ask' ? 'ask' : 'deny',
    reason: `plumb-gate: ${why}. Archived and stale-tagged files are kept out of context on purpose. Do not work around this; tell the user, who can lift it (PLUMB_GATE=off) or ask a plumb-sweep review.`,
  })
  if (tool === 'Bash') {
    const hit = typeof input.command === 'string' ? checkBash(input.command, cwd, items, exists, isDir) : null
    return hit ? { ...verdict(hit.why), path: hit.path } : { decision: 'allow' }
  }
  if (PATH_TOOLS.has(tool)) {
    const p = input.file_path ?? input.notebook_path ?? input.path
    if (typeof p !== 'string' || !p) return { decision: 'allow' }
    const abs = expand(p, cwd)
    if (archivedPath(abs, items)) return { ...verdict(`${abs} is archived`), path: abs }
    if (tool !== 'Glob' && tool !== 'Grep' && stale(abs)) return { ...verdict(`${abs} is tagged status: stale`), path: abs }
  }
  return { decision: 'allow' }
}
