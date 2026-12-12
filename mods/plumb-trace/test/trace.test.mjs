import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bashProgram, classify, outside, pathOf, taggedStale } from '../hooks/trace-lib.mjs'
import { render, summarize } from '../skills/trace-report/report.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'trace-'))

test('pathOf reads the usual input fields', () => {
  assert.equal(pathOf({ file_path: '/a' }), '/a')
  assert.equal(pathOf({ notebook_path: '/n' }), '/n')
  assert.equal(pathOf({ path: '/p' }), '/p')
  assert.equal(pathOf({ command: 'ls' }), undefined)
  assert.equal(pathOf(null), undefined)
})

test('a shell call logs only the program, never the arguments', () => {
  assert.equal(bashProgram('curl -H "Authorization: Bearer SECRET" https://x'), 'curl')
  assert.equal(bashProgram('/usr/bin/grep -r x .'), 'grep')
  const [e] = classify({ tool: 'Bash', input: { command: 'echo TOKEN=abc' }, cwd: '/p' })
  assert.equal(e.detail, 'Bash:echo')
  assert.ok(!JSON.stringify(e).includes('TOKEN'))
})

test('outside() compares against the project root', () => {
  assert.equal(outside('/p/src/a.ts', '/p'), false)
  assert.equal(outside('/q/a.ts', '/p'), true)
  assert.equal(outside('../q/a.ts', '/p'), true)
  assert.equal(outside('/q/a.ts', undefined), false)
})

test('taggedStale reads the frontmatter status', () => {
  const d = tmp()
  const f = (name, text) => (fs.writeFileSync(path.join(d, name), text), path.join(d, name))
  assert.equal(taggedStale(f('a.md', '---\nstatus: stale\n---\nbody')), true)
  assert.equal(taggedStale(f('b.md', '---\ntitle: x\nstatus: "superseded"\n---\n')), true)
  assert.equal(taggedStale(f('c.md', '---\nstatus: active\n---\n')), false)
  assert.equal(taggedStale(f('d.md', 'status: stale\nno frontmatter fence')), false)
  assert.equal(taggedStale(f('e.ts', '---\nstatus: stale\n---\n')), false)
  assert.equal(taggedStale(path.join(d, 'missing.md')), false)
})

test('classify flags archived, stale and outside edits', () => {
  const base = { cwd: '/p', stale: () => false }
  const read = classify({ ...base, tool: 'Read', input: { file_path: '/p/old.md' }, archived: () => true })
  assert.deepEqual(read.map((e) => e.kind), ['tool', 'detour.archived'])
  const stale = classify({ ...base, tool: 'Read', input: { file_path: '/p/n.md' }, stale: () => true })
  assert.deepEqual(stale.map((e) => e.kind), ['tool', 'detour.stale'])
  const out = classify({ ...base, tool: 'Edit', input: { file_path: '/q/x.ts' } })
  assert.deepEqual(out.map((e) => e.kind), ['tool', 'detour.outside'])
  const fine = classify({ ...base, tool: 'Edit', input: { file_path: '/p/src/x.ts' } })
  assert.deepEqual(fine.map((e) => e.kind), ['tool'])
  const read2 = classify({ ...base, tool: 'Read', input: { file_path: '/q/x.ts' } })
  assert.deepEqual(read2.map((e) => e.kind), ['tool'])
})

test('the hook script writes events and tolerates bad input', () => {
  const dir = tmp()
  const run = (input) =>
    spawnSync('node', [path.join(root, 'hooks', 'trace.mjs')], { input, encoding: 'utf8', env: { ...process.env, ARMORY_DIR: dir } })
  const r = run(JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: '/elsewhere/x.ts' }, cwd: '/proj', session_id: 's1' }))
  assert.equal(r.status, 0)
  assert.equal(r.stdout, '')
  const lines = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual(lines.map((l) => l.kind), ['tool', 'detour.outside'])
  assert.equal(lines[0].session, 's1')
  assert.equal(run('garbage').status, 0)
})

test('the hook reads the archive index from the shared folder', () => {
  const dir = tmp()
  fs.writeFileSync(path.join(dir, 'archive.json'), JSON.stringify({ v: 1, items: [{ path: '/proj/_archive', archivedAt: 1 }] }))
  const r = spawnSync('node', [path.join(root, 'hooks', 'trace.mjs')], {
    input: JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '/proj/_archive/plan.md' }, cwd: '/proj', session_id: 's' }),
    encoding: 'utf8',
    env: { ...process.env, ARMORY_DIR: dir },
  })
  assert.equal(r.status, 0)
  const kinds = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l).kind)
  assert.deepEqual(kinds, ['tool', 'detour.archived'])
})

test('the report counts calls and lists detours', () => {
  const events = [
    { ts: 1, kind: 'tool', detail: 'Read' },
    { ts: 2, kind: 'tool', detail: 'Bash:grep' },
    { ts: 3, kind: 'tool', detail: 'Read' },
    { ts: 4, kind: 'detour.stale', path: '/p/a.md', detail: 'x' },
  ]
  const s = summarize(events)
  assert.equal(s.calls, 3)
  assert.deepEqual(s.tools[0], ['Read', 2])
  assert.equal(s.detours.length, 1)
  assert.match(render(s), /Flagged detours: 1/)
  assert.match(render(summarize([])), /none flagged/)
})
