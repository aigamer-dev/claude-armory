import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { decide } from '../skills/prune/guard-lib.mjs'
import { apply, audit, claimsOf, memoryDirFor, parseEntry, plan } from '../skills/prune/memory-lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
// a folder inside a fresh parent, because the backup is made beside the memory folder
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mem-')), 'memory')
const put = (base, rel, text = 'x') => {
  const f = path.join(base, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, text)
  return f
}
const entry = (name, type, body) => `---\nname: ${name}\ndescription: d\nmetadata:\n  type: ${type}\n---\n\n${body}\n`

test('memoryDirFor maps a project folder to its memory folder', () => {
  assert.equal(memoryDirFor('/home/u/Work/my.proj', '/home/u'), '/home/u/.claude/projects/-home-u-Work-my-proj/memory')
})

test('parseEntry reads the name, and the type under metadata', () => {
  const { meta, body } = parseEntry(entry('n1', 'project', 'Body text'))
  assert.equal(meta.name, 'n1')
  assert.equal(meta.type, 'project')
  assert.match(body, /Body text/)
  assert.deepEqual(parseEntry('no frontmatter').meta, {})
})

test('claimsOf keeps project paths and code identifiers, and skips urls, commands and home paths', () => {
  const c = claimsOf('See `src/a.ts:42`, `RETRY_LIMIT`, `fetchUser()`, `plain`, `https://x.io/a.md`, `npm run x`, `~/.claude/x.md`, `/home/u/x.md`, `a=b`, `lower`.')
  assert.deepEqual(c.paths, ['src/a.ts'])
  assert.deepEqual(c.idents.sort(), ['RETRY_LIMIT', 'fetchUser'])
})

function fixture() {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'proj-'))
  put(proj, 'src/live.ts', 'export const KEEP_ME = 1')
  const mem = tmp()
  put(mem, 'MEMORY.md', '- [Live](live.md) — ok\n- [Gone](gone.md) — dead\n- [Dangling](missing.md) — no file\n')
  put(mem, 'live.md', entry('live', 'project', 'Uses `src/live.ts` and `KEEP_ME`.'))
  put(mem, 'gone.md', entry('gone', 'project', 'Uses `src/removed.ts` and `OLD_FLAG`.'))
  put(mem, 'who.md', entry('who', 'user', 'Prefers `src/removed.ts` style.'))
  put(mem, 'orphan.md', entry('orphan', 'reference', 'Nothing checkable.'))
  return { proj, mem }
}
const has = (project, ident) => ident === 'KEEP_ME'

test('audit flags dead references, skips user entries, finds orphans and dangling index lines', () => {
  const { proj, mem } = fixture()
  const r = audit(mem, proj, { has })
  const by = Object.fromEntries(r.entries.map((e) => [e.file, e]))
  assert.deepEqual(by['gone.md'].deadPaths, ['src/removed.ts'])
  assert.deepEqual(by['gone.md'].deadIdents, ['OLD_FLAG'])
  assert.equal(by['gone.md'].score, 3)
  assert.equal(by['live.md'].score, 0)
  assert.equal(by['who.md'].score, 0, 'a user entry is about the person, not the code')
  assert.equal(r.entries[0].file, 'gone.md', 'worst first')
  assert.deepEqual(r.orphans.sort(), ['orphan.md', 'who.md'])
  assert.deepEqual(r.danglingIndex, ['missing.md'])
  assert.equal(audit(path.join(mem, 'nope'), proj).error, 'memory folder not found')
})

test('plan refuses anything but plain entry files', () => {
  const { mem } = fixture()
  const p = plan(mem, ['gone.md', '../x.md', 'MEMORY.md', 'missing-file.md', 'sub/gone.md'], { date: '2026-03-03' })
  assert.deepEqual(p.moves.map((m) => m.file), ['gone.md'])
  assert.equal(p.refused.length, 4)
  assert.match(p.backup, /memory-backup-2026-03-03$/)
})

test('apply backs up the folder, moves the entry, trims the index, and writes a manifest', () => {
  const { mem } = fixture()
  const p = plan(mem, ['gone.md'], { date: '2026-03-03' })
  const r = apply(mem, p, { reason: 'stale', date: '2026-03-03' })
  assert.equal(r.moved, 1)
  assert.equal(r.removedIndexLines, 1)
  assert.equal(fs.existsSync(path.join(mem, 'gone.md')), false)
  assert.equal(fs.existsSync(path.join(mem, '_archive/2026-03-03/gone.md')), true)
  assert.equal(fs.existsSync(path.join(p.backup, 'gone.md')), true, 'the backup still holds the original')
  assert.doesNotMatch(fs.readFileSync(path.join(mem, 'MEMORY.md'), 'utf8'), /gone\.md/)
  assert.match(fs.readFileSync(path.join(mem, 'MEMORY.md'), 'utf8'), /live\.md/)
  const manifest = fs.readFileSync(path.join(mem, '_archive/2026-03-03/MANIFEST.md'), 'utf8')
  assert.match(manifest, /Reason: stale/)
  assert.match(manifest, /\[Gone\]\(gone\.md\)/)
  assert.match(plan(mem, ['live.md'], { date: '2026-03-03' }).backup, /memory-backup-2026-03-03-2$/, 'a second run the same day gets its own backup')
})

test('the scripts: audit prints JSON; archive is a dry run until --apply', () => {
  const { proj, mem } = fixture()
  const run = (script, ...a) => spawnSync('node', [path.join(root, 'skills/prune', script), '--project', proj, '--dir', mem, ...a], { encoding: 'utf8' })
  const a = JSON.parse(run('audit.mjs').stdout)
  assert.ok(a.flagged.includes('gone.md'))
  assert.match(run('archive.mjs', 'gone.md').stdout, /dry run/)
  assert.equal(fs.existsSync(path.join(mem, 'gone.md')), true)
  assert.match(run('archive.mjs', '--reason', 'r', '--apply', 'gone.md').stdout, /archived 1 entry/)
  assert.equal(fs.existsSync(path.join(mem, 'gone.md')), false)
  assert.equal(spawnSync('node', [path.join(root, 'skills/prune/archive.mjs')], { encoding: 'utf8' }).status, 2)
})

const S = '/x/skills/prune'
test('the guard: writes and other commands denied, scripts allowed, --apply asks', () => {
  for (const tool of ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']) assert.equal(decide({ tool, input: {} }).decision, 'deny')
  const sh = (command) => decide({ tool: 'Bash', input: { command } }).decision
  assert.equal(sh('rm -rf ~/.claude'), 'deny')
  assert.equal(sh('cat x > y'), 'deny')
  assert.equal(sh(`node "${S}/audit.mjs" --project .`), 'allow')
  assert.equal(sh(`node "${S}/archive.mjs" --reason r a.md`), 'allow')
  assert.equal(sh(`node "${S}/archive.mjs" --reason r --apply a.md`), 'ask')
  assert.equal(sh(`node "${S}/audit.mjs" && rm x`), 'deny')
  assert.equal(sh('node /evil/audit.mjs'), 'deny')
  const g = spawnSync('node', [path.join(root, 'skills/prune/guard.mjs')], { input: 'garbage', encoding: 'utf8' })
  assert.equal(JSON.parse(g.stdout).hookSpecificOutput.permissionDecision, 'deny')
})
