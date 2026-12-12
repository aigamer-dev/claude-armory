import fs from 'node:fs'
import path from 'node:path'

export const STALE_STATUS = /^---\s*\n(?:[^\n]*\n){0,30}?\s*status:\s*["']?(stale|archived|superseded|obsolete)\b/i
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'NotebookRead'])

/** The file a tool call touched, if its input names one. */
export function pathOf(input) {
  if (!input || typeof input !== 'object') return undefined
  const p = input.file_path ?? input.notebook_path ?? input.path
  return typeof p === 'string' && p ? p : undefined
}

/** For a shell call, keep only the program name: a command line can hold secrets. */
export function bashProgram(command) {
  if (typeof command !== 'string') return undefined
  const first = command.trim().split(/\s+/)[0] || ''
  return path.basename(first).slice(0, 40) || undefined
}

/** Does the file's frontmatter mark it stale, archived, superseded or obsolete? */
export function taggedStale(file) {
  try {
    if (!/\.(md|mdx|markdown|txt)$/i.test(file)) return false
    const fd = fs.openSync(file, 'r')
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

/** True when `file` is not inside `root`. */
export function outside(file, root) {
  if (!root) return false
  const rel = path.relative(path.resolve(root), path.resolve(root, file))
  return rel.startsWith('..') || path.isAbsolute(rel)
}

/**
 * Turn one tool call into a list of events. The first is always the call itself;
 * detour flags follow. `archived(file)` and `stale(file)` are injected so the
 * rules are testable without a filesystem.
 */
export function classify({ tool, input, cwd, archived = () => false, stale = taggedStale }) {
  const file = pathOf(input)
  const out = [{ kind: 'tool', path: file, detail: tool === 'Bash' ? `Bash:${bashProgram(input?.command) ?? ''}` : tool }]
  if (file) {
    const abs = path.resolve(cwd || '.', file)
    if (READ_TOOLS.has(tool) || EDIT_TOOLS.has(tool)) {
      if (archived(abs)) out.push({ kind: 'detour.archived', path: file, detail: `${tool} on an archived file` })
      else if (stale(abs)) out.push({ kind: 'detour.stale', path: file, detail: `${tool} on a file tagged stale` })
    }
    if (EDIT_TOOLS.has(tool) && outside(abs, cwd)) {
      out.push({ kind: 'detour.outside', path: file, detail: `${tool} outside the project` })
    }
  }
  return out
}
