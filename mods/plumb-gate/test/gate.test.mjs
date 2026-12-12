import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { archivedPath, decide, segments, taggedStale, words } from '../hooks/gate-lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const no = () => false
const d = (over) => decide({ cwd: '/p', stale: no, exists: no, ...over })

test('archive folders and indexed paths count as archived', () => {
  assert.equal(archivedPath('/p/_archive/a.md'), true)
  assert.equal(archivedPath('/p/x/.archive/deep/a.md'), true)
  assert.equal(archivedPath('/p/archive/a.md'), false, 'a plain "archive" folder is not enough')
  assert.equal(archivedPath('/p/notes/old.md', [{ path: '/p/notes' }]), true)
  assert.equal(archivedPath('/p/notes2/old.md', [{ path: '/p/notes' }]), false)
})

test('Read, Edit, Write and Grep of an archived file are denied; others pass', () => {
  for (const tool of ['Read', 'Edit', 'Write', 'Grep']) {
    const r = d({ tool, input: { file_path: '/p/_archive/plan.md', path: '/p/_archive/plan.md' } })
    assert.equal(r.decision, 'deny', tool)
    assert.match(r.reason, /plumb-gate/)
  }
  assert.equal(d({ tool: 'Read', input: { file_path: '/p/src/a.ts' } }).decision, 'allow')
  assert.equal(d({ tool: 'Read', input: { file_path: 'relative/ok.md' } }).decision, 'allow')
  assert.equal(d({ tool: 'Read', input: { file_path: '_archive/rel.md' } }).decision, 'deny', 'relative to cwd')
  assert.equal(d({ tool: 'Read', input: {} }).decision, 'allow')
  assert.equal(d({ tool: 'WebFetch', input: { url: 'x' } }).decision, 'allow')
})

test('a stale-tagged file is denied for Read and Edit, not for a Grep or Glob pattern', () => {
  assert.equal(d({ tool: 'Read', input: { file_path: '/p/n.md' }, stale: () => true }).decision, 'deny')
  assert.equal(d({ tool: 'Edit', input: { file_path: '/p/n.md' }, stale: () => true }).decision, 'deny')
  assert.equal(d({ tool: 'Glob', input: { path: '/p/n.md' }, stale: () => true }).decision, 'allow')
})

test('ask mode asks instead of denying', () => {
  assert.equal(d({ tool: 'Read', input: { file_path: '/p/_archive/a.md' }, mode: 'ask' }).decision, 'ask')
})

test('plumb-sweep agents are exempt', () => {
  const input = { file_path: '/p/_archive/a.md' }
  assert.equal(d({ tool: 'Read', input, agentType: 'plumb-sweep:sweep-checker' }).decision, 'allow')
  assert.equal(d({ tool: 'Read', input, agentType: 'plumb-sweeper-evil' }).decision, 'deny')
  assert.equal(d({ tool: 'Read', input, agentType: 'general-purpose' }).decision, 'deny')
})

test('shell: reading an archive path is denied, metadata and moving in are allowed', () => {
  const bash = (command, over = {}) => d({ tool: 'Bash', input: { command }, ...over }).decision
  assert.equal(bash('cat _archive/a.md'), 'deny')
  assert.equal(bash('cat "/p/_archive/a.md" | head'), 'deny')
  assert.equal(bash('FOO=1 sudo cat ~/x/.archive/a.md'), 'deny')
  assert.equal(bash('ls _archive'), 'allow')
  assert.equal(bash('mkdir -p _archive/2026'), 'allow')
  assert.equal(bash('mv notes/old.md _archive/old.md'), 'allow')
  assert.equal(bash('mv _archive/old.md notes/old.md'), 'deny', 'moving out reads it back')
  assert.equal(bash('cp _archive/old.md notes/'), 'deny')
  assert.equal(bash('echo hello && cat src/a.ts'), 'allow')
  assert.equal(bash('echo ok && cat _archive/a.md'), 'deny', 'any segment can trip it')
  assert.equal(bash('git status'), 'allow')
})

test('shell: a recursive search from a folder holding an archive must exclude it', () => {
  const exists = (p) => p === path.join('/p', '_archive')
  const isDir = (p) => p === '/p' || p === '/p/src'
  const bash = (command) => d({ tool: 'Bash', input: { command }, exists, isDir }).decision
  assert.equal(bash('grep -r TODO .'), 'deny')
  assert.equal(bash('rg TODO'), 'deny')
  assert.equal(bash("rg TODO --glob '!_archive'"), 'allow')
  assert.equal(bash('grep -r TODO . --exclude-dir=_archive'), 'allow')
  assert.equal(bash('grep -r TODO src'), 'allow')
  assert.equal(bash('find . -name "*.md"'), 'deny')
  const viaIndex = d({ tool: 'Bash', input: { command: 'rg x' }, items: [{ path: '/p/old-notes' }] })
  assert.equal(viaIndex.decision, 'deny')
  assert.match(viaIndex.reason, /old-notes/)
})

test('words and segments', () => {
  assert.deepEqual(words(`grep -r "a b" 'c d' e`), ['grep', '-r', 'a b', 'c d', 'e'])
  assert.deepEqual(segments('a && b | c; d\ne'), ['a', 'b', 'c', 'd', 'e'])
})

test('taggedStale reads the frontmatter', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'))
  const f = path.join(dir, 'a.md')
  fs.writeFileSync(f, '---\nstatus: superseded\n---\n')
  assert.equal(taggedStale(f), true)
  fs.writeFileSync(f, '---\nstatus: active\n---\n')
  assert.equal(taggedStale(f), false)
})

function run(script, input, env = {}) {
  return spawnSync('node', [path.join(root, 'hooks', script)], { input, encoding: 'utf8', env: { ...process.env, ...env } })
}

test('the hook prints a PreToolUse deny and logs it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'))
  const r = run('gate.mjs', JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '/p/_archive/a.md' }, cwd: '/p', session_id: 's' }), { ARMORY_DIR: dir })
  assert.equal(r.status, 0)
  const out = JSON.parse(r.stdout).hookSpecificOutput
  assert.equal(out.hookEventName, 'PreToolUse')
  assert.equal(out.permissionDecision, 'deny')
  assert.match(out.permissionDecisionReason, /archived/)
  const ev = JSON.parse(fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim())
  assert.equal(ev.kind, 'gate.deny')
})

test('the hook prints nothing for an allowed call, bad input, or PLUMB_GATE=off', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'))
  const env = { ARMORY_DIR: dir }
  const allowed = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '/p/a.ts' }, cwd: '/p' })
  assert.equal(run('gate.mjs', allowed, env).stdout, '')
  assert.equal(run('gate.mjs', 'garbage', env).stdout, '')
  const denied = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '/p/_archive/a.md' }, cwd: '/p' })
  assert.equal(run('gate.mjs', denied, { ...env, PLUMB_GATE: 'off' }).stdout, '')
  assert.equal(JSON.parse(run('gate.mjs', denied, { ...env, PLUMB_GATE_MODE: 'ask' }).stdout).hookSpecificOutput.permissionDecision, 'ask')
})

test('the hook reads the archive index', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'))
  fs.writeFileSync(path.join(dir, 'archive.json'), JSON.stringify({ v: 1, items: [{ path: '/p/old' }] }))
  const r = run('gate.mjs', JSON.stringify({ tool_name: 'Read', tool_input: { file_path: '/p/old/x.md' }, cwd: '/p' }), { ARMORY_DIR: dir })
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny')
})

test('the session note mentions the index size', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'))
  fs.writeFileSync(path.join(dir, 'archive.json'), JSON.stringify({ v: 1, items: [{ path: '/a' }, { path: '/b' }] }))
  const r = run('session-start.mjs', '{}', { ARMORY_DIR: dir })
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /2 indexed/)
})
