import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply, plan } from '../skills/sweep/archive-lib.mjs'
import { decide } from '../skills/sweep/guard-lib.mjs'
import { findDocs, inspect, refsOf, scan, statusOf, todosOf } from '../skills/sweep/scan-lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'))
const put = (base, rel, text = 'x') => {
  const f = path.join(base, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, text)
  return f
}

test('refsOf takes links and backticked paths, and skips urls and junk', () => {
  const r = refsOf('See [a](docs/a.md#x), `src/b.ts`, [u](https://x.com/a.md), `npm run build`, `a b.md`, `/abs/c.md`, and `README.md`.')
  assert.deepEqual(r.sort(), ['README.md', 'docs/a.md', 'src/b.ts'])
})

test('statusOf and todosOf', () => {
  assert.equal(statusOf('---\nstatus: Superseded\n---\n'), 'superseded')
  assert.equal(statusOf('no frontmatter'), undefined)
  assert.deepEqual(todosOf('TODO(bug/123) and FIXME(alice) but TODO: plain'), ['TODO(bug/123)', 'FIXME(alice)'])
})

test('findDocs skips archives, node_modules and the usual project files', () => {
  const b = tmp()
  put(b, 'notes/plan.md')
  put(b, 'README.md')
  put(b, '_archive/old.md')
  put(b, 'node_modules/p/x.md')
  put(b, 'src/a.ts')
  assert.deepEqual(findDocs(b).map((f) => path.relative(b, f)), ['notes/plan.md'])
})

test('inspect finds dead references, a status tag, and references changed after the doc', () => {
  const b = tmp()
  put(b, 'src/live.ts')
  const doc = put(b, 'notes/plan.md', '---\nstatus: stale\n---\nUses `src/live.ts` and `src/gone.ts`. TODO(bug/9)\n')
  const dates = { 'notes/plan.md': 1_000_000, 'src/live.ts': 2_000_000 }
  const r = inspect(b, doc, { now: 1_000_000 + 90 * 86_400_000, dateOf: (rel) => dates[rel] })
  assert.deepEqual(r.deadRefs, ['src/gone.ts'])
  assert.deepEqual(r.changedAfter, ['src/live.ts'])
  assert.equal(r.status, 'stale')
  assert.deepEqual(r.todos, ['TODO(bug/9)'])
  assert.equal(r.ageDays, 90)
  assert.equal(r.score, 5 + 2 + 1 + 1 + 1)
})

test('a clean document scores zero and is not flagged', () => {
  const b = tmp()
  put(b, 'src/a.ts')
  put(b, 'notes/ok.md', 'Mentions `src/a.ts`.')
  const r = scan(b, { dateOf: () => Date.now() })
  assert.equal(r.scanned, 1)
  assert.equal(r.flagged.length, 0)
})

test('scan.mjs prints JSON for a git repo', () => {
  const b = tmp()
  put(b, 'notes/old.md', 'Points at `gone/file.ts`.')
  const r = spawnSync('node', [path.join(root, 'skills/sweep/scan.mjs'), b], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.equal(JSON.parse(r.stdout).flagged[0].deadRefs[0], 'gone/file.ts')
})

test('plan refuses anything unsafe', () => {
  const b = tmp()
  put(b, 'a.md')
  put(b, '_archive/2026-01-01/b.md')
  fs.symlinkSync(path.join(b, 'a.md'), path.join(b, 'link.md'))
  fs.mkdirSync(path.join(b, 'dir'))
  const p = plan(b, ['a.md', '../escape.md', '_archive/2026-01-01/b.md', 'missing.md', 'link.md', 'dir'], { date: '2026-01-01' })
  assert.deepEqual(p.moves.map((m) => m.rel), ['a.md'])
  assert.deepEqual(p.refused.map((r) => r.why), ['outside the project', 'already in an archive', 'does not exist', 'is a symlink', 'is not a regular file'])
})

test('apply moves files, keeps the tree, and writes a manifest; nothing is deleted', () => {
  const b = tmp()
  put(b, 'notes/a.md', 'AAA')
  const p = plan(b, ['notes/a.md'], { date: '2026-02-02' })
  apply(p.moves, p.dir, { reason: 'stale', date: '2026-02-02' })
  assert.equal(fs.existsSync(path.join(b, 'notes/a.md')), false)
  assert.equal(fs.readFileSync(path.join(b, '_archive/2026-02-02/notes/a.md'), 'utf8'), 'AAA')
  const manifest = fs.readFileSync(path.join(b, '_archive/2026-02-02/MANIFEST.md'), 'utf8')
  assert.match(manifest, /notes\/a\.md/)
  assert.match(manifest, /Reason: stale/)
  assert.equal(plan(b, ['notes/a.md'], { date: '2026-02-02' }).refused[0].why, 'does not exist')
})

test('archive.mjs is a dry run by default and --apply updates the shared index', () => {
  const b = tmp()
  const shared = tmp()
  put(b, 'notes/a.md')
  const run = (...a) => spawnSync('node', [path.join(root, 'skills/sweep/archive.mjs'), '--root', b, ...a], { encoding: 'utf8', env: { ...process.env, ARMORY_DIR: shared } })
  const dry = run('notes/a.md')
  assert.equal(dry.status, 0)
  assert.match(dry.stdout, /dry run/)
  assert.equal(fs.existsSync(path.join(b, 'notes/a.md')), true)
  const real = run('--reason', 'test', '--apply', 'notes/a.md')
  assert.match(real.stdout, /archived 1 file/)
  assert.equal(fs.existsSync(path.join(b, 'notes/a.md')), false)
  const idx = JSON.parse(fs.readFileSync(path.join(shared, 'archive.json'), 'utf8'))
  assert.equal(idx.items.length, 1)
  assert.match(idx.items[0].path, /_archive/)
  assert.equal(run().status, 2)
})

const S = '/x/skills/sweep'
test('the guard denies writes and unknown shell commands', () => {
  for (const tool of ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']) assert.equal(decide({ tool, input: {} }).decision, 'deny')
  const sh = (command) => decide({ tool: 'Bash', input: { command } }).decision
  assert.equal(sh('rm -rf notes'), 'deny')
  assert.equal(sh('mv a b'), 'deny')
  assert.equal(sh('echo hi > file'), 'deny')
  assert.equal(sh('cat $(echo x)'), 'deny')
  assert.equal(sh('ls && rm x'), 'deny')
  assert.equal(sh('curl http://x'), 'deny')
  assert.equal(sh('git commit -m x'), 'deny')
  assert.equal(sh('git push'), 'deny')
})

test('the guard allows scan, a dry run and read-only git; --apply asks', () => {
  const sh = (command) => decide({ tool: 'Bash', input: { command } }).decision
  assert.equal(sh(`node "${S}/scan.mjs" .`), 'allow')
  assert.equal(sh(`node "${S}/archive.mjs" --reason r a.md`), 'allow')
  assert.equal(sh(`node "${S}/archive.mjs" --reason r --apply a.md`), 'ask')
  assert.equal(sh('git log -1 --format=%cs -- notes/a.md'), 'allow')
  assert.equal(sh('git -C /p status'), 'allow')
  assert.equal(sh('ls notes | wc -l'), 'allow')
  assert.equal(sh(`node "${S}/scan.mjs" . && node "${S}/archive.mjs" --apply a.md`), 'ask')
  assert.equal(sh(`node /evil/scan.mjs`), 'deny')
})

test('guard.mjs prints a hook decision, and denies on garbage input', () => {
  const g = path.join(root, 'skills/sweep/guard.mjs')
  const run = (input) => spawnSync('node', [g], { input, encoding: 'utf8' })
  assert.equal(JSON.parse(run(JSON.stringify({ tool_name: 'Write', tool_input: {} })).stdout).hookSpecificOutput.permissionDecision, 'deny')
  assert.equal(run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } })).stdout, '')
  assert.equal(JSON.parse(run('garbage').stdout).hookSpecificOutput.permissionDecision, 'deny')
})
