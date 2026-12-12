import fs from 'node:fs'
import path from 'node:path'

/** Plan a move of each file into <root>/_archive/<date>/<relative path>. Refuses anything unsafe. */
export function plan(root, files, { date = new Date().toISOString().slice(0, 10), archiveName = '_archive' } = {}) {
  const base = fs.realpathSync(root)
  const moves = []
  const refused = []
  for (const f of files) {
    const abs = path.resolve(base, f)
    const rel = path.relative(base, abs)
    let why
    if (rel.startsWith('..') || path.isAbsolute(rel)) why = 'outside the project'
    else if (rel.split(path.sep).some((s) => s === archiveName || s === '.archive')) why = 'already in an archive'
    else {
      let st
      try {
        st = fs.lstatSync(abs)
      } catch {
        why = 'does not exist'
      }
      if (st && st.isSymbolicLink()) why = 'is a symlink'
      else if (st && !st.isFile()) why = 'is not a regular file'
    }
    const to = path.join(base, archiveName, date, rel)
    if (!why && fs.existsSync(to)) why = 'destination exists'
    if (why) refused.push({ file: f, why })
    else moves.push({ from: abs, to, rel })
  }
  return { moves, refused, dir: path.join(base, archiveName, date) }
}

/** Move the files and write MANIFEST.md beside them. Returns the destination paths. */
export function apply(moves, dir, { reason = '', date = new Date().toISOString().slice(0, 10) } = {}) {
  const done = []
  for (const m of moves) {
    fs.mkdirSync(path.dirname(m.to), { recursive: true })
    fs.renameSync(m.from, m.to)
    done.push(m)
  }
  if (done.length) {
    const lines = done.map((m) => `- \`${m.rel}\` (was ${m.from})`)
    fs.appendFileSync(
      path.join(dir, 'MANIFEST.md'),
      `# Archived ${date}\n\n${reason ? `Reason: ${reason}\n\n` : ''}${lines.join('\n')}\n\nTo restore, move a file back to its original path.\n`,
    )
  }
  return done
}
