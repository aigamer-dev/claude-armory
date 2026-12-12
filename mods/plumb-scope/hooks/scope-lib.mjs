import fs from 'node:fs'
import path from 'node:path'

export const SCOPE_FILE = path.join('.claude', 'plumb-scope.json')
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

/** Glob to RegExp: ** crosses folders, * and ? stay inside one. A pattern with no wildcard also matches everything under it. */
export function globToRegExp(glob) {
  let g = glob.replace(/^\.\//, '').replace(/\\/g, '/')
  const dirLike = g.endsWith('/')
  if (dirLike) g += '**'
  let re = ''
  for (let i = 0; i < g.length; i++) {
    const c = g[i]
    if (c === '*') {
      if (g[i + 1] === '*') {
        i++
        if (g[i + 1] === '/') {
          i++
          re += '(?:.*/)?'
        } else re += '.*'
      } else re += '[^/]*'
    } else if (c === '?') re += '[^/]'
    else re += c.replace(/[.+^${}()|[\]]/g, '\\$&')
  }
  const bare = !/[*?]/.test(glob) && !dirLike
  return new RegExp(`^${re}${bare ? '(?:/.*)?' : ''}$`)
}

/** Walk up from cwd to the nearest scope file. Returns { file, root } or undefined. */
export function findScope(cwd, exists = fs.existsSync) {
  let dir = path.resolve(cwd || '.')
  for (;;) {
    const file = path.join(dir, SCOPE_FILE)
    if (exists(file)) return { file, root: dir }
    const up = path.dirname(dir)
    if (up === dir) return undefined
    dir = up
  }
}

/** Parse and validate a scope file. Returns { allow, mode, note } or { error }. */
export function parseScope(text) {
  try {
    const data = JSON.parse(text)
    if (!data || !Array.isArray(data.allow) || !data.allow.length || !data.allow.every((g) => typeof g === 'string' && g.trim())) {
      return { error: 'allow must be a non-empty list of path patterns' }
    }
    return { allow: data.allow.map((g) => g.trim()), mode: data.mode === 'deny' ? 'deny' : 'ask', note: typeof data.note === 'string' ? data.note.slice(0, 200) : '' }
  } catch {
    return { error: 'not valid JSON' }
  }
}

/** Decide one edit. `scope` is a parsed scope and `root` the folder that holds .claude/plumb-scope.json. */
export function decide({ tool, input, cwd, scope, root }) {
  if (!scope || !EDIT_TOOLS.has(tool) || !input || typeof input !== 'object') return { decision: 'allow' }
  const p = input.file_path ?? input.notebook_path
  if (typeof p !== 'string' || !p) return { decision: 'allow' }
  const abs = path.resolve(cwd || root, p)
  const rel = path.relative(root, abs).split(path.sep).join('/')
  const tail =
    ' Doing nothing is a valid result: if the task needs changes outside the scope, stop and report which files and why, and let the user widen the scope (/plumb-scope:scope).'
  if (rel === SCOPE_FILE.split(path.sep).join('/')) {
    return { decision: 'deny', reason: `plumb-scope: the scope file is changed only by the user, with /plumb-scope:scope.`, path: abs }
  }
  const outside = rel.startsWith('..') || path.isAbsolute(rel)
  const inScope = !outside && scope.allow.some((g) => globToRegExp(g).test(rel))
  if (inScope) return { decision: 'allow' }
  const where = outside ? 'outside the project' : 'not in the declared scope'
  return {
    decision: scope.mode,
    reason: `plumb-scope: ${rel || abs} is ${where} (allowed: ${scope.allow.join(', ')}).${tail}`,
    path: abs,
  }
}
